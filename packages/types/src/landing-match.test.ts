import { describe, expect, test } from "bun:test";
import {
	closeness,
	isReadingList,
	type MatchSource,
	matchFacts,
} from "./landing-match.ts";

const match = (a: MatchSource, b: MatchSource) =>
	closeness(matchFacts(a), matchFacts(b));

describe("closeness", () => {
	test("two telling tags are enough", () => {
		expect(
			match(
				{ name: "A", tags: ["crm", "invoicing"] },
				{ name: "B", tags: ["crm", "invoicing", "php"] }
			)
		).toEqual({ common: 2, score: 2, shared: ["crm", "invoicing"] });
	});

	test("one telling tag only when both say it of themselves", () => {
		const a = { name: "A", tagline: "Track your time", tags: ["time-tracker"] };
		expect(
			match(a, {
				name: "B",
				tagline: "Time tracking for teams",
				tags: ["time-tracker"],
			})?.score
		).toBe(2);
		expect(
			match(a, { name: "C", tagline: "Invoices", tags: ["time-tracker"] })
		).toBeNull();
	});

	test("an exact tag, or many tags in common, needs one side to say it", () => {
		const says = {
			name: "A",
			tagline: "Text to speech on your machine",
			tags: ["text-to-speech"],
		};
		expect(
			match(says, { name: "B", tagline: "Voices", tags: ["text-to-speech"] })
		).not.toBeNull();
		const tags = ["kanban", "typescript", "self-hosted"];
		expect(
			match(
				{ name: "A", tagline: "A kanban board", tags },
				{ name: "B", tagline: "Plan work", tags }
			)?.common
		).toBe(3);
	});

	test("languages, hosts and other common tags never count", () => {
		const tags = ["typescript", "react", "open-source", "self-hosted", "cli"];
		expect(match({ name: "A", tags }, { name: "B", tags })).toBeNull();
	});

	test("a product is no alternative to its own line", () => {
		const tags = ["fine-tuning", "training"];
		const tool = (name: string) => ({
			name,
			tagline: "Kanban invoices",
			tags: [...tags, "kanban", "invoicing"],
		});
		expect(match(tool("Unsloth"), tool("Unsloth Studio"))).toBeNull();
		expect(match(tool("Unsloth"), tool("unsloth"))).toBeNull();
		expect(match(tool("Zed"), tool("Zedless"))).not.toBeNull();
	});

	test("a list of links is no alternative to a tool", () => {
		const tags = ["crm", "invoicing"];
		const list = { name: "Awesome CRM", tagline: "A curated list", tags };
		expect(isReadingList(list)).toBe(true);
		expect(isReadingList({ name: "x", tags: ["awesome-list"] })).toBe(true);
		expect(match(list, { name: "B", tags })).toBeNull();
		expect(match(list, { ...list, name: "CRM links" })).not.toBeNull();
	});

	test("missing fields match nothing", () => {
		expect(match({}, {})).toBeNull();
		expect(match({ tags: null }, { name: null, tags: ["crm"] })).toBeNull();
	});
});
