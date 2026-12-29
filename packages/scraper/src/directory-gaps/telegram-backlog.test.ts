import { describe, expect, test } from "bun:test";
import { fakeDeps, payloadOf } from "../bulk/fake-store.ts";
import {
	ingestTelegramBacklog,
	telegramExportSchema,
} from "./telegram-backlog.ts";

const backlog = telegramExportSchema.parse({
	id: 42,
	messages: [
		{
			date_unixtime: "1735689600",
			from: null,
			id: 1,
			text: ["see ", { text: "https://acme.dev", type: "link" }],
			type: "message",
		},
		{
			date_unixtime: "1735689700",
			id: 2,
			text: "again https://acme.dev and https://other.dev",
			type: "message",
		},
		{ date_unixtime: "1735689800", id: 3, type: "service" },
	],
	name: "Vault",
});

describe("ingestTelegramBacklog", () => {
	test("a dry run counts the new links and writes nothing", async () => {
		const fake = fakeDeps();
		fake.RawSource.seed({ kind: "telegram", url: "https://acme.dev" });

		expect(
			await ingestTelegramBacklog(fake.deps, backlog, {
				channel: "vault",
				dryRun: true,
			})
		).toEqual({ inserted: 1, known: 1, messages: 2, urls: 2 });
		expect(fake.RawSource.docs).toHaveLength(1);
		expect(fake.RawSource.updates).toEqual([]);
		expect(fake.ScrapeJob.all()).toEqual([]);
	});

	test("stores each link once and records the count on a job", async () => {
		const fake = fakeDeps();
		const first = await ingestTelegramBacklog(fake.deps, backlog, {
			channel: "vault",
		});

		expect(first).toEqual({
			inserted: 2,
			jobId: expect.any(String),
			known: 0,
			messages: 2,
			urls: 2,
		});
		expect(
			payloadOf(fake.RawSource.one({ url: "https://acme.dev" })).channelName
		).toBe("vault");
		expect(fake.ScrapeJob.all()[0]).toMatchObject({
			sourceKind: "telegram",
			stats: { ingest: { inserted: 2 } },
			status: "done",
		});

		const again = await ingestTelegramBacklog(fake.deps, backlog, {
			channel: "vault",
		});

		expect(again).toMatchObject({ inserted: 0, known: 2 });
		expect(fake.RawSource.docs).toHaveLength(2);
	});

	test("an export without a post stores nothing", async () => {
		const fake = fakeDeps();
		const empty = telegramExportSchema.parse({ messages: [{ id: 1 }] });

		expect(
			await ingestTelegramBacklog(fake.deps, empty, { channel: "news" })
		).toMatchObject({ inserted: 0, messages: 0, urls: 0 });
	});

	test("refuses what is not an export", () => {
		for (const body of [null, [], {}, { messages: [] }, { messages: "x" }]) {
			expect(telegramExportSchema.safeParse(body).success).toBe(false);
		}
	});
});
