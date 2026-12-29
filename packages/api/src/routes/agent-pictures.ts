import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { objectIdSchema } from "../lib/agent/agent-contract.ts";
import { chatIdSchema } from "../lib/agent/agent-conversation-turns.ts";
import {
	MAX_IMAGE_REQUEST_BYTES,
	readUploadedImage,
} from "../lib/image-upload/image-upload.ts";
import {
	admitAgentWrite,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/**
 * The pictures of the AI chat, mounted at /agent/pictures. All routes need a
 * signed-in member; a picture that is not theirs answers 404 as if it did not
 * exist, for everybody, admins too.
 *
 * - GET /: whether pictures can be added now
 * - POST /?chat=<chat id>, a form with `file`: store one for that chat
 * - GET /:id: the picture itself
 * - DELETE /:id: remove one that no message carries yet
 */
const agentPictures = new Hono<AppEnv>();

agentPictures.use("*", requireUserMiddleware());
agentPictures.use("*", bodyLimit({ maxSize: MAX_IMAGE_REQUEST_BYTES }));

function userId(c: Context<AppEnv>): string {
	return (c.get("user") as { id: string }).id;
}

async function pictures() {
	return await import("../lib/agent/agent-pictures.ts");
}

agentPictures.get("/", async (c) => {
	const { chatPicturesOn } = await pictures();
	c.header("Cache-Control", "private, no-store");
	return c.json({ enabled: chatPicturesOn() });
});

agentPictures.post("/", async (c) => {
	const { chatPicturesOn, savePicture } = await pictures();
	if (!chatPicturesOn()) {
		return c.json({ error: "Pictures are not available." }, 503);
	}
	const chatId = chatIdSchema.safeParse(c.req.query("chat"));
	if (!chatId.success) {
		return c.json({ error: "Invalid chat" }, 400);
	}
	try {
		await admitAgentWrite(userId(c));
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: "Too many pictures. Try again later." }, 429);
		}
		throw error;
	}
	const form = await c.req.formData().catch(() => null);
	const read = await readUploadedImage(form?.get("file"));
	if ("error" in read) {
		return c.json({ error: read.error }, read.status);
	}
	const saved = await savePicture(userId(c), chatId.data, read.image);
	if (saved === "limit") {
		return c.json({ error: "Too many pictures. Try again tomorrow." }, 429);
	}
	if (saved === "storage") {
		return c.json({ error: "The picture could not be stored." }, 503);
	}
	c.header("Cache-Control", "private, no-store");
	return c.json(saved, 201);
});

agentPictures.get("/:id", async (c) => {
	const id = objectIdSchema.safeParse(c.req.param("id"));
	if (!id.success) {
		return c.json({ error: "Not found" }, 404);
	}
	const { ownsPicture, readPicture } = await pictures();
	// The browser may keep the picture but asks each time, so a copy on a
	// shared computer is of no use after signing out.
	const etag = `"${id.data}"`;
	const headers = {
		"Cache-Control": "private, no-cache",
		ETag: etag,
		Vary: "Cookie",
	};
	if (c.req.header("If-None-Match") === etag) {
		return (await ownsPicture(userId(c), id.data))
			? c.body(null, 304, headers)
			: c.json({ error: "Not found" }, 404);
	}
	const picture = await readPicture(userId(c), id.data);
	if (!picture) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.body(picture.bytes, 200, {
		...headers,
		"Content-Disposition": "inline",
		"Content-Type": picture.mediaType,
		"X-Content-Type-Options": "nosniff",
	});
});

agentPictures.delete("/:id", async (c) => {
	const id = objectIdSchema.safeParse(c.req.param("id"));
	const { discardPicture } = await pictures();
	if (!(id.success && (await discardPicture(userId(c), id.data)))) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ deleted: true });
});

export { agentPictures };
