import { expect, test } from "bun:test";
import { buildPostPayload } from "./post-payload";

const POST = {
	draft: { markdown: "Out now", text: "Out now" },
	photos: [],
	projectId: "",
	type: "launch",
} as unknown as Parameters<typeof buildPostPayload>[0];

test("a post asks for reactions only when its author turned them on", () => {
	expect(buildPostPayload(POST)).not.toHaveProperty("allowReactions");
	expect(
		buildPostPayload({ ...POST, allowReactions: false })
	).not.toHaveProperty("allowReactions");
	expect(buildPostPayload({ ...POST, allowReactions: true })).toMatchObject({
		allowReactions: true,
	});
});
