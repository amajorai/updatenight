/**
 * A provider for development that delivers nothing: every email becomes two
 * files in a folder, the html to open in a browser and a json with the
 * envelope (to, subject, headers, text). newsletterProvider() never picks
 * it in production.
 *
 * Like the real provider it keeps its word on the idempotency key: the same
 * key a second time writes nothing and answers the same id, so a run that is
 * resumed shows in the folder exactly what a reader would have got.
 */
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { listHeaderFault } from "./list-headers.ts";
import {
	type NewsletterMessage,
	type NewsletterProvider,
	ProviderRejectError,
} from "./provider.ts";

const UNSAFE_NAME_RE = /[^a-z0-9-]+/gi;
const MAX_NAME_LENGTH = 120;

export interface OutboxFiles {
	exists(path: string): Promise<boolean>;
	mkdir(dir: string): Promise<void>;
	writeFile(path: string, content: string): Promise<void>;
}

const diskFiles: OutboxFiles = {
	exists: async (path) => {
		try {
			await stat(path);
			return true;
		} catch {
			return false;
		}
	},
	mkdir: async (dir) => {
		await mkdir(dir, { recursive: true });
	},
	writeFile: (path, content) => writeFile(path, content, "utf8"),
};

/** The file name part of an idempotency key: letters, digits and dashes. */
export function outboxName(idempotencyKey: string): string {
	const name = idempotencyKey
		.replace(UNSAFE_NAME_RE, "-")
		.slice(0, MAX_NAME_LENGTH);
	if (!name.replaceAll("-", "")) {
		throw new Error("The message has no usable idempotency key");
	}
	return name;
}

export class OutboxNewsletterProvider implements NewsletterProvider {
	readonly name = "outbox";
	readonly dir: string;
	private readonly files: OutboxFiles;

	constructor(dir: string, files: OutboxFiles = diskFiles) {
		this.dir = dir;
		this.files = files;
	}

	async send(message: NewsletterMessage): Promise<string> {
		// The outbox shows what a reader would get, so it takes only what
		// the real provider takes: every email has one-click unsubscribe.
		const headerFault = listHeaderFault(message.headers);
		if (headerFault) {
			throw new ProviderRejectError(headerFault);
		}
		const name = outboxName(message.idempotencyKey);
		const id = `outbox-${name}`;
		const htmlPath = join(this.dir, `${name}.html`);
		if (await this.files.exists(htmlPath)) {
			return id;
		}
		await this.files.mkdir(this.dir);
		const envelope = {
			id,
			from: message.from,
			to: message.to,
			replyTo: message.replyTo,
			subject: message.subject,
			headers: message.headers,
			text: message.text,
		};
		await this.files.writeFile(
			join(this.dir, `${name}.json`),
			`${JSON.stringify(envelope, null, "\t")}\n`
		);
		await this.files.writeFile(htmlPath, message.html);
		return id;
	}
}
