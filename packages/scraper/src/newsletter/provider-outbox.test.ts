import { describe, expect, it } from "bun:test";
import { join } from "node:path";
import type { NewsletterMessage } from "./provider.ts";
import {
	type OutboxFiles,
	OutboxNewsletterProvider,
	outboxName,
} from "./provider-outbox.ts";

class MemoryFiles implements OutboxFiles {
	readonly files = new Map<string, string>();

	exists(path: string) {
		return Promise.resolve(this.files.has(path));
	}

	mkdir() {
		return Promise.resolve();
	}

	writeFile(path: string, content: string) {
		this.files.set(path, content);
		return Promise.resolve();
	}
}

const message: NewsletterMessage = {
	from: "Update Night <hello@updatenight.com>",
	to: "reader@example.com",
	replyTo: "hello@updatenight.com",
	subject: "This week",
	html: "<p>Hi</p>",
	text: "Hi",
	headers: {
		"List-Unsubscribe": "<https://api.updatenight.com/api/newsletter/u/t>",
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	},
	idempotencyKey: "6b140cd6415d7ca1483db726",
};

describe("OutboxNewsletterProvider", () => {
	it("writes the html and the envelope of an email", async () => {
		const files = new MemoryFiles();
		const outbox = new OutboxNewsletterProvider("/out", files);
		const id = await outbox.send(message);
		expect(id).toBe(`outbox-${message.idempotencyKey}`);
		expect(
			files.files.get(join("/out", `${message.idempotencyKey}.html`))
		).toBe(message.html);
		const envelope = JSON.parse(
			files.files.get(join("/out", `${message.idempotencyKey}.json`)) ?? "{}"
		);
		expect(envelope).toMatchObject({
			to: message.to,
			subject: message.subject,
			headers: message.headers,
			text: message.text,
		});
	});

	it("keeps its word on the idempotency key", async () => {
		const files = new MemoryFiles();
		const outbox = new OutboxNewsletterProvider("/out", files);
		await outbox.send(message);
		const again = await outbox.send({ ...message, html: "<p>changed</p>" });
		expect(again).toBe(`outbox-${message.idempotencyKey}`);
		expect(
			files.files.get(join("/out", `${message.idempotencyKey}.html`))
		).toBe(message.html);
	});

	it("refuses an email without one-click unsubscribe, as the useSend sender does", async () => {
		const files = new MemoryFiles();
		const outbox = new OutboxNewsletterProvider("/out", files);
		const { "List-Unsubscribe-Post": _post, ...noPost } = message.headers;
		await expect(outbox.send({ ...message, headers: noPost })).rejects.toThrow(
			"The message does not ask for one-click unsubscribe"
		);
		expect(files.files.size).toBe(0);
	});

	it("makes a safe file name of any key", () => {
		expect(outboxName("test-6b14/../../etc")).toBe("test-6b14-etc");
		expect(() => outboxName("../")).toThrow();
	});
});
