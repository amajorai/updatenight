import { describe, expect, it, mock } from "bun:test";
import type { FollowTopicRef } from "@updatenight/types";
import type { AlertMessage } from "./messages.ts";
import {
	sendTopicSummaries,
	summaryDay,
	type TopicSummaryDeps,
} from "./topic-summary.ts";

// Ten in the morning in Singapore.
const NOW = new Date("2026-12-30T02:00:00.000Z");
const AGENTS: FollowTopicRef = {
	key: "ai-agents",
	kind: "tag",
	name: "#ai-agents",
};
const TOOLS: FollowTopicRef = {
	key: "developer-tools",
	kind: "category",
	name: "Developer Tools",
};

function setup(overrides: Partial<TopicSummaryDeps> = {}) {
	const claimed = new Set<string>();
	const sent: { message: AlertMessage; userId: string }[] = [];
	const deps: TopicSummaryDeps = {
		channelsOn: () => true,
		claim: (userId, day) => {
			const key = `${userId}:${day}`;
			const first = !claimed.has(key);
			claimed.add(key);
			return Promise.resolve(first);
		},
		count: () => Promise.resolve(12),
		deliver: (userId, message) => {
			sent.push({ message, userId });
			return Promise.resolve("sent");
		},
		giveBack: mock(async () => undefined),
		logFailure: mock(() => undefined),
		reachable: () => Promise.resolve(["ada", "bob"]),
		readers: () =>
			Promise.resolve([
				{ topics: [AGENTS], userId: "ada" },
				{ topics: [AGENTS, TOOLS], userId: "bob" },
				{ topics: [TOOLS], userId: "unreachable" },
			]),
		...overrides,
	};
	return { deps, sent };
}

describe("summaryDay", () => {
	it("is the 24 hours up to nine in Singapore", () => {
		expect(summaryDay(NOW)).toEqual({
			before: new Date("2026-12-30T01:00:00.000Z"),
			day: "2026-12-30",
			from: new Date("2026-12-29T01:00:00.000Z"),
		});
	});

	it("is sent from nine in the morning until nine at night", () => {
		expect(summaryDay(new Date("2026-12-30T00:59:00Z"))).toBeNull();
		expect(summaryDay(new Date("2026-12-30T01:00:00Z"))?.day).toBe(
			"2026-12-30"
		);
		expect(summaryDay(new Date("2026-12-30T13:00:00Z"))?.day).toBe(
			"2026-12-30"
		);
		expect(summaryDay(new Date("2026-12-30T13:01:00Z"))).toBeNull();
	});
});

describe("sendTopicSummaries", () => {
	it("sends one alert a day for all topics of a member", async () => {
		const { deps, sent } = setup();
		await sendTopicSummaries(deps, NOW);
		await sendTopicSummaries(deps, new Date(NOW.getTime() + 300_000));
		expect(sent).toEqual([
			{
				message: {
					body: "See what came out in the last day.",
					path: "/tags/ai-agents",
					tag: "topics-2026-12-30",
					title: "12 new in #ai-agents",
					type: "topic",
				},
				userId: "ada",
			},
			{
				message: {
					body: "#ai-agents, Developer Tools",
					path: "/?sort=following",
					tag: "topics-2026-12-30",
					title: "12 new in your topics",
					type: "topic",
				},
				userId: "bob",
			},
		]);
	});

	it("says nothing when nothing came out", async () => {
		const { deps, sent } = setup({ count: () => Promise.resolve(0) });
		await sendTopicSummaries(deps, NOW);
		expect(sent).toEqual([]);
		expect(deps.giveBack).not.toHaveBeenCalled();
	});

	it("gives a failed one back for a later run", async () => {
		const { deps } = setup({
			count: ({ userId }) =>
				userId === "ada"
					? Promise.reject(new Error("database"))
					: Promise.resolve(1),
			deliver: () => Promise.resolve("failed"),
		});
		await sendTopicSummaries(deps, NOW);
		expect(deps.giveBack).toHaveBeenCalledTimes(2);
		expect(deps.logFailure).toHaveBeenCalledTimes(1);
	});

	it("sends nothing while alerts are off or the server stops", async () => {
		const off = setup({ channelsOn: () => false });
		await sendTopicSummaries(off.deps, NOW);
		const stopping = setup({ stopping: () => true });
		await sendTopicSummaries(stopping.deps, NOW);
		expect([...off.sent, ...stopping.sent]).toEqual([]);
	});
});
