import { describe, expect, it } from "bun:test";
import {
	arrange,
	buildProfile,
	EXPLORE_EVERY,
	type ForYouCandidate,
	type ForYouSignal,
	feature,
	featuresOf,
	HALF_LIFE_DAYS,
	rankForYou,
	reasonFor,
	scoreCandidates,
	signalWeight,
	topFeatures,
} from "./for-you-rank.ts";
import { freshness } from "./for-you-scores.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const still = () => 0;

function signal(
	action: ForYouSignal["action"],
	fields: Parameters<typeof featuresOf>[0],
	extra: Partial<ForYouSignal> = {}
): ForYouSignal {
	return {
		action,
		at: NOW,
		features: featuresOf(fields),
		label: "Cursor",
		target: "entry:a",
		type: "entry",
		...extra,
	};
}

function candidate(
	key: string,
	fields: Parameters<typeof featuresOf>[0],
	extra: Partial<ForYouCandidate> = {}
): ForYouCandidate {
	return {
		fallbackReason: "Popular now",
		features: featuresOf(fields),
		freshness: 0,
		key,
		payload: key,
		popularity: 0.2,
		type: key.slice(0, key.indexOf(":")) as ForYouCandidate["type"],
		...extra,
	};
}

describe("features", () => {
	it("folds tags and kinds but keeps categories and ids as stored", () => {
		expect(feature("tag", " #AI ")).toBe("tag:ai");
		expect(feature("kind", "MCP")).toBe("kind:mcp");
		expect(feature("cat", "Code Editors")).toBe("cat:Code Editors");
		expect(feature("brand", "6b09")).toBe("brand:6b09");
		expect(feature("tag", "  ")).toBeNull();
		expect(featuresOf({ tags: ["AI", "ai", "#ai"] })).toEqual(["tag:ai"]);
	});
});

describe("signal weight", () => {
	it("halves every half-life, but picks and not interested last", () => {
		const fresh = signalWeight({ action: "save", at: NOW }, NOW);
		const old = signalWeight({ action: "save", at: ago(HALF_LIFE_DAYS) }, NOW);
		expect(fresh).toBe(4);
		expect(old).toBeCloseTo(2, 5);
		expect(signalWeight({ action: "pick", at: ago(400) }, NOW)).toBe(6);
		expect(signalWeight({ action: "not-interested", at: ago(400) }, NOW)).toBe(
			-8
		);
	});

	it("a recent read outweighs an old save of another category", () => {
		const profile = buildProfile(
			[
				signal("save", { categories: ["Design"] }, { at: ago(90) }),
				signal("dwell", { categories: ["Coding"] }, { at: ago(1) }),
			],
			NOW
		);
		expect(topFeatures(profile, "cat", 2)).toEqual(["Coding", "Design"]);
	});
});

describe("reasons", () => {
	it("say which thing the person did", () => {
		expect(reasonFor({ action: "pick", label: "Cursor" })).toBe(
			"Because you love Cursor"
		);
		expect(
			reasonFor({ action: "pick", label: "The Verge", outlet: true })
		).toBe("From The Verge, one of your sources");
		expect(reasonFor({ action: "more-like-this", label: "Zed" })).toBe(
			"More like Zed, as you asked"
		);
		expect(reasonFor({ action: "save", label: "Zed" })).toBe(
			"Because you saved Zed"
		);
		expect(reasonFor({ action: "like", label: "Ada's post" })).toBe(
			"Because you liked Ada's post"
		);
		expect(reasonFor({ action: "dwell", label: "A story", type: "news" })).toBe(
			"Because you read A story"
		);
		expect(reasonFor({ action: "open", label: "Zed", type: "entry" })).toBe(
			"Because you looked at Zed"
		);
	});

	it("a row takes the reason of its strongest signal, else its fallback", () => {
		const profile = buildProfile(
			[
				signal("open", { categories: ["Coding"] }, { label: "Zed" }),
				signal("save", { categories: ["Coding"] }, { label: "Cursor" }),
			],
			NOW
		);
		const [fits, other] = scoreCandidates(
			profile,
			[
				candidate("entry:b", { categories: ["Coding"] }),
				candidate("entry:c", { categories: ["Music"] }),
			],
			{ random: still }
		);
		expect(fits?.reason).toBe("Because you saved Cursor");
		expect(other?.reason).toBe("Popular now");
	});
});

describe("scoring", () => {
	it("leaves out a card marked not interested, and cards like it sink", () => {
		const profile = buildProfile(
			[signal("not-interested", { brand: "spam" }, { target: "entry:bad" })],
			NOW
		);
		const scored = scoreCandidates(
			profile,
			[
				candidate("entry:bad", { brand: "spam" }),
				candidate("entry:same-maker", { brand: "spam" }),
				candidate("entry:fine", { brand: "good" }),
			],
			{ random: still }
		);
		const keys = scored.map((row) => row.key);
		expect(keys).not.toContain("entry:bad");
		// 10 * tanh(-0.8) * 1.2 is about -8, past the cut.
		expect(keys).not.toContain("entry:same-maker");
		expect(keys).toContain("entry:fine");
	});

	it("puts what matches the taste over what is only popular", () => {
		const profile = buildProfile(
			[signal("like", { tags: ["rust"] }, { type: "post" })],
			NOW
		);
		const [first] = scoreCandidates(
			profile,
			[
				candidate("entry:popular", { tags: ["js"] }, { popularity: 0.6 }),
				candidate("entry:rusty", { tags: ["Rust"] }, { popularity: 0.1 }),
			],
			{ random: still }
		);
		expect(first?.key).toBe("entry:rusty");
	});

	it("drops a card already opened, sinks one only seen, and never cites a card to itself", () => {
		const coding = { categories: ["Coding"] };
		const profile = buildProfile(
			[
				signal("open", coding, { label: "Zed", target: "entry:zed" }),
				signal("dwell", coding, { label: "Orca", target: "entry:orca" }),
			],
			NOW
		);
		const scored = scoreCandidates(
			profile,
			[
				candidate("entry:zed", coding, { popularity: 1 }),
				candidate("entry:orca", coding, { popularity: 1 }),
				candidate("entry:new", coding, { popularity: 0.2 }),
			],
			{ random: still }
		);
		expect(scored.map((row) => row.key)).toEqual(["entry:new", "entry:orca"]);
		expect(scored[0]?.reason).toBe("Because you looked at Orca");
		// Orca's own dwell is the strongest signal: it falls back, not "you looked at Orca".
		expect(scored[1]?.reason).toBe("Popular now");
	});

	it("skips excluded and repeated cards", () => {
		const profile = buildProfile([], NOW);
		const scored = scoreCandidates(
			profile,
			[
				candidate("entry:a", {}),
				candidate("entry:a", {}),
				candidate("entry:b", {}),
			],
			{ exclude: new Set(["entry:b"]), random: still }
		);
		expect(scored.map((row) => row.key)).toEqual(["entry:a"]);
	});
});

describe("arrange", () => {
	it("keeps one maker from filling the rows", () => {
		const profile = buildProfile(
			[signal("save", { brand: "acme" }), signal("save", { brand: "beta" })],
			NOW
		);
		const scored = scoreCandidates(
			profile,
			[
				candidate("entry:a1", { brand: "acme" }, { popularity: 1 }),
				candidate("entry:a2", { brand: "acme" }, { popularity: 0.9 }),
				candidate("entry:a3", { brand: "acme" }, { popularity: 0.8 }),
				candidate("entry:b1", { brand: "beta" }, { popularity: 0.1 }),
			],
			{ random: still }
		);
		const rows = arrange(scored, 4, { explore: false });
		expect(rows.map((row) => row.key).slice(0, 2)).toEqual([
			"entry:a1",
			"entry:b1",
		]);
	});

	it("keeps a loved outlet four rows apart, however strong the taste", () => {
		const profile = buildProfile(
			[
				signal("share", { brand: "The Decoder", topics: ["gemini"] }),
				signal("dwell", { brand: "The Decoder", topics: ["gemini"] }),
			],
			NOW
		);
		const decoder = Array.from({ length: 4 }, (_, at) =>
			candidate(
				`news:d${at}`,
				{ brand: "The Decoder", topics: ["gemini"] },
				{ freshness: 1, popularity: 1 }
			)
		);
		const others = Array.from({ length: 9 }, (_, at) =>
			candidate(`news:o${at}`, { brand: `outlet${at}` }, { popularity: 0 })
		);
		const scored = scoreCandidates(profile, [...decoder, ...others], {
			random: still,
		});
		const rows = arrange(scored, 12, { explore: false });
		const at = rows
			.map((row, index) => (row.key.startsWith("news:d") ? index : -1))
			.filter((index) => index >= 0);
		// Four other rows between each, then the outlet comes back first.
		expect(at).toEqual([0, 5, 10]);
	});

	it("gives every fifth row to something outside the taste", () => {
		const fits = Array.from({ length: 8 }, (_, at) =>
			candidate(
				`entry:fit${at}`,
				{ brand: `maker${at}`, categories: ["Coding"] },
				{ popularity: 1 }
			)
		);
		const outside = candidate(
			"news:new",
			{ topics: ["space"] },
			{ freshness: 1, popularity: 0 }
		);
		const { rows } = rankForYou(
			[signal("save", { categories: ["Coding"] })],
			[...fits, outside],
			{ limit: 6, now: NOW, random: still }
		);
		expect(rows[EXPLORE_EVERY - 1]?.key).toBe("news:new");
		expect(rows[EXPLORE_EVERY - 1]?.reason).toBe("Popular now");
	});

	it("with nothing learned yet, ranks by popularity and freshness alone", () => {
		const { profile, rows } = rankForYou(
			[],
			[
				candidate("entry:quiet", {}, { popularity: 0.1 }),
				candidate("news:fresh", {}, { freshness: 1, popularity: 0.1 }),
				candidate("entry:loved", {}, { popularity: 0.9 }),
			],
			{ limit: 3, now: NOW, random: still }
		);
		expect(profile.taste.size).toBe(0);
		expect(rows.map((row) => row.key)).toEqual([
			"news:fresh",
			"entry:loved",
			"entry:quiet",
		]);
	});
});

describe("freshness", () => {
	it("is 1 when new and halves each half-life", () => {
		expect(freshness(NOW, NOW, 36)).toBe(1);
		expect(freshness(new Date(NOW.getTime() - 36 * 3_600_000), NOW, 36)).toBe(
			0.5
		);
		expect(freshness("not a date", NOW, 36)).toBe(0);
	});
});
