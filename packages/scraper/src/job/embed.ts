/**
 * Last step of the ingestion job (docs/ops/ingestion-job.md): asks the server
 * to write the search vectors of new entries. A long backfill outlives its
 * request, and a second request beside it would embed the same entries twice,
 * so this waits while vectors are still being written and then asks again.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { errorMessage } from "../error-text.ts";

const ATTEMPTS = 5;
const POLL_SECONDS = 60;
const MAX_WAIT_SECONDS = 60 * 60;

export interface BackfillAnswer {
	embedded: number;
	failed: number;
	lastError: string | null;
	total: number;
}

export interface EmbedDeps {
	/** One backfill request. Null when the connection ended without an answer. */
	backfill: () => Promise<BackfillAnswer | null>;
	log: (line: string) => void;
	sleep: (seconds: number) => Promise<void>;
	/** Whether vectors were written in the last minutes. */
	writing: () => Promise<boolean>;
}

export async function runEmbed(deps: EmbedDeps): Promise<void> {
	let waited = 0;
	for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
		while (await deps.writing()) {
			if (waited >= MAX_WAIT_SECONDS) {
				throw new Error("vectors are still being written after an hour");
			}
			await deps.sleep(POLL_SECONDS);
			waited += POLL_SECONDS;
		}
		const answer = await deps.backfill();
		if (answer) {
			deps.log(
				`embed: ${answer.embedded} of ${answer.total} entries, ${answer.failed} failed`
			);
			if (answer.failed > 0) {
				throw new Error(answer.lastError ?? "some entries got no vectors");
			}
			return;
		}
		deps.log(`embed: no answer (attempt ${attempt} of ${ATTEMPTS})`);
		await deps.sleep(POLL_SECONDS);
	}
	throw new Error(`the server gave no answer in ${ATTEMPTS} attempts`);
}

/** Reads an answer; an error status is a failure, not a reason to ask again. */
export async function readAnswer(response: Response): Promise<BackfillAnswer> {
	if (!response.ok) {
		const text = (await response.text()).slice(0, 200);
		throw new Error(`the server answered ${response.status}: ${text}`);
	}
	return (await response.json()) as BackfillAnswer;
}

async function main(): Promise<void> {
	if (!process.env.POSTGRES_URL) {
		console.log("embed: skipped, no POSTGRES_URL");
		return;
	}
	const { connectPg } = await import("@updatenight/db");
	const url = new URL(
		"/api/cron/embed-backfill",
		process.env.INGEST_SERVER_URL
	);
	await runEmbed({
		backfill: async () => {
			const response = await fetch(url, {
				method: "POST",
				headers: { "x-cron-secret": process.env.CRON_SECRET ?? "" },
			}).catch(() => null);
			return response ? await readAnswer(response) : null;
		},
		log: (line) => console.log(line),
		sleep: (seconds) => sleep(seconds * 1000),
		writing: async () => {
			const result = await connectPg().query(
				"SELECT 1 FROM entry_chunks WHERE updated_at > now() - interval '3 minutes' LIMIT 1"
			);
			return result.rows.length > 0;
		},
	});
}

if (import.meta.main) {
	main()
		.then(() => process.exit(0))
		.catch((error: unknown) => {
			console.error(`embed: ${errorMessage(error)}`);
			process.exit(1);
		});
}
