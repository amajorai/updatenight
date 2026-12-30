// A made-up chat model and a made-up private bucket for the AI chat. Answers
// have to come in pieces and Stop has to reach the model, which outside.mjs
// cannot do (it answers a whole body at once). So this is a server of its own
// on this machine, started by `prepare` in feature-ai-chat.scenes.mjs. No
// model is called and no key is real.

import { createServer } from "node:http";
import { picture } from "./outside.picture.mjs";

const PORT = 3998;
export const MODEL = `http://127.0.0.1:${PORT}`;
/** No other site answers for this feature. */
export const answers = {};

// What a person picks from their files.
const png = (name, ...how) => ({
	buffer: picture(...how),
	mimeType: "image/png",
	name,
});
export const WIDE = png("wide.png", 1200, 675, [60, 140, 220]);
export const TALL = png("tall.png", 500, 1100, [220, 90, 90]);
export const SMALL = png("small.png", 64, 64, [70, 180, 110]);
export const HUGE = {
	buffer: Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(8_500_000)]),
	mimeType: "image/gif",
	name: "a-long-screen-recording-of-the-whole-evening.gif",
};
export const DAMAGED = {
	buffer: Buffer.from("this is no picture"),
	mimeType: "image/png",
	name: "damaged.png",
};
export const TEXT = {
	buffer: Buffer.from("some words"),
	mimeType: "text/plain",
	name: "notes.txt",
};

const STORAGE_FILE = /api.src.lib.r2-storage\.ts$/;
const BUCKET_ADDRESS =
	/`https:\/\/\$\{env\.R2_ACCOUNT_ID\}\.r2\.cloudflarestorage\.com`/;

// The storage client talks over node:https, which outside.preload.mjs does not
// see, so in the API its address is changed where it is written.
globalThis.Bun?.plugin({
	name: "chat-bucket",
	setup(build) {
		build.onLoad({ filter: STORAGE_FILE }, async (file) => {
			const code = await globalThis.Bun.file(file.path).text();
			if (!BUCKET_ADDRESS.test(code)) {
				throw new Error("the address of the bucket is written another way");
			}
			return {
				contents: code.replace(BUCKET_ADDRESS, `"${MODEL}/bucket"`),
				loader: "ts",
			};
		});
	},
});

const LONG = `Here is how the two readers compare, and how to start.

## What to look at

1. **Speed** on a file of 2 GB
2. What it says when the log ends in the middle of a line
3. Whether it runs on your own machine

- Harbour tool reads the file in pieces
	- so the memory stays small
- Log Lantern reads it whole

### Set it up

\`\`\`bash
bunx harbour-tool read ./logs/agent-2026-12-30.jsonl --explain --from "2026-12-30T00:00:00Z" --to "2026-12-30T23:59:59Z"
\`\`\`

\`\`\`ts
import { readLog } from "harbour-tool";

const answer = await readLog("./logs/agent.jsonl", { explain: true });
for (const step of answer.steps) {
	console.log(step.tool, step.result);
}
\`\`\`

| Tool | Price | Reads | Runs on your machine | Good for |
| --- | --- | --- | --- | --- |
| [Harbour tool 1](/tools/harbour-tool-1) | Free | 2 GB in 4 seconds | Yes | Long logs of one agent |
| Log Lantern | $12 a month | 200 MB in 9 seconds | No, in the cloud | A team that shares its logs |
| Night Reader | Free | 1 GB in 7 seconds | Yes | Reading on a phone |

> The fix is nearly always one line.

Use \`--explain\` first. The address of the full list is https://example.com/a-very-long-address/that-has-no-place-to-break/and-goes-on/for-a-long-while.

THE END`;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PIECE = /[\s\S]{1,24}/g;
const PAGE_DATA = /Untrusted page data \(JSON\): (.*)$/s;
/** How long a piece takes. */
const SLOWLY = [
	["SLOW", 120],
	["LONG", 80],
];
const BROKEN = /BROKEN.*/;
/** The last pieces of the long answer, which `holdTheEnd` keeps back. */
const LAST = LONG.length - 48;
let mayEnd = null;
/** The long answer stops shortly before its end until the caller lets go. */
export function holdTheEnd() {
	const { promise, resolve } = Promise.withResolvers();
	mayEnd = promise;
	return resolve;
}
/** Pieces of a few words, as a model sends them. */
const pieces = (text) => text.match(PIECE) ?? [];
const line = (value) => `data: ${JSON.stringify(value)}\n\n`;
const words = (content) => line({ choices: [{ delta: { content } }] });

/** What the last question asked, and what went along with it. */
function questionOf({ messages }) {
	const system = messages.find(({ role }) => role === "system")?.content ?? "";
	const page = system.match(PAGE_DATA)?.[1];
	const last = messages.findLast(({ role }) => role === "user")?.content;
	const parts = Array.isArray(last) ? last : [{ text: last, type: "text" }];
	return {
		page: page ? JSON.parse(page) : null,
		pictures: parts.filter(({ image_url: image }) =>
			image?.url.startsWith("data:image/")
		).length,
		// A question without an answer goes along in front of the next one.
		text: parts
			.map(({ text }) => text ?? "")
			.join("\n")
			.split("\n\n")
			.at(-1),
	};
}

/** What the page's data calls itself, whatever kind of page it is. */
function nameOf(content) {
	const { body, name, title } =
		content?.entry ?? content?.item ?? content ?? {};
	return title ?? name ?? body ?? JSON.stringify(content)?.slice(0, 200);
}

function answerTo({ page, pictures, text }) {
	if (text.includes("LONG")) {
		return LONG;
	}
	if (text.includes("SLOW")) {
		return "One more line of a slow answer. ".repeat(400);
	}
	if (pictures > 0) {
		return `I can see ${pictures} of your pictures.`;
	}
	if (text.includes("PAGE")) {
		return page
			? `You are on ${page.path}. It says: ${nameOf(page.content)}`
			: "I was not told which page you are on.";
	}
	return "Yes, that works.";
}

const failedOnce = new Set();
/** Questions whose connection was closed before the answer was over. */
export const stopped = [];

async function chat(body, outgoing) {
	const question = questionOf(body);
	const { text } = question;
	const key = text.match(BROKEN)?.[0];
	if (key && !failedOnce.has(key)) {
		failedOnce.add(key);
		return outgoing.writeHead(500).end();
	}
	let open = true;
	outgoing.on("close", () => {
		open = false;
		if (!outgoing.writableEnded) {
			stopped.push(text);
		}
	});
	outgoing.writeHead(200, { "content-type": "text/event-stream" });
	outgoing.flushHeaders();
	if (text.includes("SILENT")) {
		await wait(60_000);
	}
	const pause = SLOWLY.find(([word]) => text.includes(word))?.[1] ?? 25;
	const answer = answerTo(question);
	let sent = 0;
	for (const piece of pieces(answer)) {
		if (answer === LONG && sent > LAST) {
			await mayEnd;
		}
		if (!open) {
			return;
		}
		outgoing.write(words(piece));
		sent += piece.length;
		await wait(pause);
	}
	if (text.includes("HALFWAY")) {
		return outgoing.end(line({ error: { message: "made up" } }));
	}
	outgoing.write(line({ choices: [{ delta: {}, finish_reason: "stop" }] }));
	outgoing.end("data: [DONE]\n\n");
}

/** Vectors that mean nothing, one for each text. */
function vectors({ dimensions = 768, input }) {
	const texts = [input].flat();
	return {
		data: texts.map((_, index) => ({
			embedding: Array.from({ length: dimensions }, (_one, at) =>
				at === index % dimensions ? 1 : 0
			),
			index,
		})),
	};
}

const files = new Map();
function bucket(method, key, body, outgoing) {
	if (method === "PUT") {
		files.set(key, body);
		return outgoing.writeHead(200, { etag: '"made-up"' }).end();
	}
	if (method === "DELETE") {
		files.delete(key);
		return outgoing.writeHead(204).end();
	}
	const file = files.get(key);
	return outgoing.writeHead(file ? 200 : 404).end(file);
}

/** Questions of other features, which have a made-up model in outside.mjs. */
const OTHER_MODEL =
	"https://opencode.ai/inference/go/openai/v1/chat/completions";
async function passOn(body, outgoing) {
	// Not at the top: outside.mjs loads this file itself.
	const { ASKED, OUTSIDE } = await import("./outside.mjs");
	const answer = await fetch(OUTSIDE, {
		body,
		headers: { [ASKED]: OTHER_MODEL, "content-type": "application/json" },
		method: "POST",
	});
	outgoing.writeHead(answer.status, { "content-type": "application/json" });
	outgoing.end(Buffer.from(await answer.arrayBuffer()));
}

export async function startModel() {
	const server = createServer(async (incoming, outgoing) => {
		outgoing.setHeader("connection", "close");
		const chunks = [];
		for await (const chunk of incoming) {
			chunks.push(chunk);
		}
		const body = Buffer.concat(chunks);
		const { pathname } = new URL(incoming.url, MODEL);
		try {
			if (pathname.startsWith("/bucket/")) {
				bucket(incoming.method, pathname, body, outgoing);
			} else if (pathname === "/v1/embeddings") {
				outgoing.end(JSON.stringify(vectors(JSON.parse(body))));
			} else if (pathname === "/v1/chat/completions") {
				const question = JSON.parse(body);
				// Only the chat wants its answer piece by piece.
				await (question.stream
					? chat(question, outgoing)
					: passOn(body, outgoing));
			} else {
				outgoing.writeHead(404).end();
			}
		} catch (error) {
			console.log(`made-up model: ${error.stack}`);
			outgoing.destroy();
		}
	});
	await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
	// It ends with the test.
	server.unref();
}
