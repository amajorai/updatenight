import { describe, expect, it } from "bun:test";
import {
	addAgentActivityItem,
	completeAgentActivityItem,
	createAgentActivityItem,
	getAgentActivityStorageKey,
	groupAgentActivityByDay,
	MAX_AGENT_ACTIVITY_ITEMS,
	MAX_AGENT_ACTIVITY_TITLE_LENGTH,
	parseAgentActivity,
	summarizeAgentPrompt,
} from "./agent-activity.ts";

describe("agent activity", () => {
	it("stores a short, whitespace-normalized title for each prompt", () => {
		expect(summarizeAgentPrompt("  Summarize   the catalog\nupdates ")).toBe(
			"Summarize the catalog updates"
		);
		expect(summarizeAgentPrompt(" ")).toBe("New request");
		expect(summarizeAgentPrompt("x".repeat(120))).toHaveLength(
			MAX_AGENT_ACTIVITY_TITLE_LENGTH
		);
	});

	it("keeps activity keys separate for each agent", () => {
		expect(getAgentActivityStorageKey("catalog-guide")).not.toBe(
			getAgentActivityStorageKey("release-planner")
		);
	});

	it("settles only the matching in-progress activity item", () => {
		const workingItem = createAgentActivityItem(
			"run-1",
			"Find tools for writing tests",
			"2026-09-25T08:00:00.000Z"
		);
		const finishedItem = createAgentActivityItem(
			"run-2",
			"Summarize recent updates",
			"2026-09-25T08:02:00.000Z"
		);
		const entries = addAgentActivityItem([finishedItem], workingItem);
		const settled = completeAgentActivityItem(
			entries,
			"run-1",
			"2026-09-25T08:00:05.000Z",
			{ kind: "completed" }
		);

		expect(settled[0]?.outcome).toEqual({
			completedAt: "2026-09-25T08:00:05.000Z",
			kind: "completed",
		});
		expect(settled[1]?.outcome).toEqual({ kind: "working" });
	});

	it("records stopped requests as failed activity", () => {
		const item = createAgentActivityItem(
			"run-1",
			"Plan a release",
			"2026-09-25T08:00:00.000Z"
		);
		const [settled] = completeAgentActivityItem(
			[item],
			"run-1",
			"2026-09-25T08:00:03.000Z",
			{ kind: "failed", reason: "stopped" }
		);

		expect(settled?.outcome).toEqual({
			finishedAt: "2026-09-25T08:00:03.000Z",
			kind: "failed",
			reason: "stopped",
		});
	});

	it("groups entries under local day labels", () => {
		const now = new Date(2026, 8, 25, 12);
		const today = createAgentActivityItem(
			"today",
			"Today's request",
			new Date(2026, 8, 25, 9).toISOString()
		);
		const yesterday = createAgentActivityItem(
			"yesterday",
			"Yesterday's request",
			new Date(2026, 8, 24, 9).toISOString()
		);

		expect(
			groupAgentActivityByDay([today, yesterday], now).map(
				(group) => group.label
			)
		).toEqual(["Today", "Yesterday"]);
	});

	it("counts days in the viewer's zone", () => {
		const now = new Date("2026-09-25T02:00:00.000Z");
		const items = [
			"2026-09-24T20:00:00.000Z",
			"2026-06-10T20:00:00.000Z",
			"2025-12-31T20:00:00.000Z",
		].map((time) => createAgentActivityItem(time, "Request", time));
		const labels = (zone: string) =>
			groupAgentActivityByDay(items, now, zone).map((group) => group.label);

		expect(labels("Asia/Singapore")).toEqual(["Today", "11 Jun", "1 Jan"]);
		expect(labels("UTC")).toEqual(["Yesterday", "10 Jun", "31 Dec 2025"]);
	});

	it("validates and caps values loaded from browser storage", () => {
		const entries = Array.from(
			{ length: MAX_AGENT_ACTIVITY_ITEMS + 1 },
			(_, index) =>
				createAgentActivityItem(
					`run-${index}`,
					`Request ${index}`,
					new Date(Date.UTC(2026, 8, 25, 8, index)).toISOString()
				)
		);
		const raw = JSON.stringify([
			...entries,
			{
				id: "bad",
				title: "bad",
				startedAt: "invalid",
				outcome: { kind: "working" },
			},
		]);

		expect(parseAgentActivity(raw)).toHaveLength(MAX_AGENT_ACTIVITY_ITEMS);
		expect(parseAgentActivity("not-json")).toEqual([]);
	});
});
