import { describe, expect, test } from "bun:test";
import { fakeDeps } from "../bulk/fake-store.ts";
import type { SourceMessage } from "../bulk/shares.ts";
import { type ChannelReaders, ingestChannelsStep } from "./channels-step.ts";

function post(kind: SourceMessage["kind"], url: string): SourceMessage {
	return {
		channelName: "vault",
		date: new Date("2026-12-01T00:00:00.000Z"),
		embeds: [],
		id: "1",
		kind,
		text: `see ${url}`,
	};
}

function setup(readers: Partial<ChannelReaders>) {
	const fake = fakeDeps();
	const writes: [Record<string, unknown>, string | undefined][] = [];
	const write = (fields: Record<string, unknown>, error?: string) => {
		writes.push([fields, error]);
		return Promise.resolve();
	};
	const unexpected = () => Promise.reject(new Error("must not be read"));
	return {
		fake,
		readers: {
			discord: unexpected,
			github: unexpected,
			telegram: unexpected,
			...readers,
		},
		write,
		writes,
	};
}

describe("ingestChannelsStep", () => {
	test("stores the links of the named channels only", async () => {
		const { fake, readers, write, writes } = setup({
			telegram: () =>
				Promise.resolve({ messages: [post("telegram", "https://acme.dev")] }),
		});

		const result = await ingestChannelsStep(
			fake.deps,
			["telegram"],
			write,
			readers
		);

		expect(result.telegram).toMatchObject({ inserted: 1, urls: 1 });
		expect(fake.RawSource.docs).toHaveLength(1);
		expect(writes).toEqual([
			[{ "stats.channels.telegram": result.telegram }, undefined],
		]);
	});

	test("a channel that cannot be read is noted and the next one is read", async () => {
		const { fake, readers, write, writes } = setup({
			discord: () =>
				Promise.resolve({ messages: [post("discord", "https://acme.dev")] }),
			telegram: () => Promise.reject(new Error("relay down")),
		});

		const result = await ingestChannelsStep(
			fake.deps,
			["telegram", "discord"],
			write,
			readers
		);

		expect(Object.keys(result)).toEqual(["discord"]);
		expect(writes[0]).toEqual([
			{ "stats.channels.telegram": null },
			"telegram: relay down",
		]);
		expect(fake.RawSource.docs).toHaveLength(1);
	});

	test("a channel without posts changes no stored link", async () => {
		const { fake, readers, write } = setup({
			telegram: () => Promise.resolve({ messages: [] }),
		});
		fake.RawSource.seed({
			kind: "feed",
			processed: true,
			url: "https://a.dev",
		});

		expect(
			await ingestChannelsStep(fake.deps, ["telegram"], write, readers)
		).toEqual({});
		expect(fake.RawSource.updates).toEqual([]);
	});
});
