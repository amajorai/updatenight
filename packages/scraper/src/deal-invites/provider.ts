/**
 * The email provider seam. This branch has exactly one provider, the
 * dry-run one, which writes each message to a JSON file and sends nothing.
 * The send path (a real provider, List-Unsubscribe headers, webhooks) is
 * added later behind its own flags; runDealInvites refuses any provider
 * whose dryRun is not true until then.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { OutboundEmailKind } from "@updatenight/types/deals";

export interface OutboundMessage {
	campaignSlug: string;
	from: string;
	html: string;
	kind: OutboundEmailKind;
	/** The OutboundEmail row of this message. */
	outboundEmailId: string;
	subject: string;
	templateVersion: string;
	text: string;
	to: string;
}

export interface EmailProvider {
	/** True for a provider that never delivers anything. */
	readonly dryRun: boolean;
	/** Stored on the OutboundEmail row. */
	readonly name: string;
	/** Hands the message over and returns the provider's message id. */
	send(message: OutboundMessage): Promise<string>;
}

export interface FileWriter {
	mkdir(dir: string): Promise<void>;
	writeFile(path: string, content: string): Promise<void>;
}

const nodeFiles: FileWriter = {
	async mkdir(dir) {
		await mkdir(dir, { recursive: true });
	},
	async writeFile(path, content) {
		await writeFile(path, content, "utf8");
	},
};

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

/** Writes every message to <dir>/<outboundEmailId>.json. Sends nothing. */
export class DryRunProvider implements EmailProvider {
	readonly dryRun = true;
	readonly name = "dry-run";
	readonly dir: string;
	private readonly files: FileWriter;
	private madeDir = false;

	constructor(dir: string, files: FileWriter = nodeFiles) {
		this.dir = dir;
		this.files = files;
	}

	async send(message: OutboundMessage): Promise<string> {
		if (!SAFE_ID_RE.test(message.outboundEmailId)) {
			throw new Error(
				`Unsafe outbound email id for a file name: ${message.outboundEmailId}`
			);
		}
		if (!this.madeDir) {
			await this.files.mkdir(this.dir);
			this.madeDir = true;
		}
		const name = `${message.outboundEmailId}.json`;
		await this.files.writeFile(
			join(this.dir, name),
			`${JSON.stringify(message, null, 2)}\n`
		);
		return `dry-run:${name}`;
	}
}
