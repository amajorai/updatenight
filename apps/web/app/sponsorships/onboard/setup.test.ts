import { describe, expect, test } from "bun:test";
import {
	firstForm,
	loadSetup,
	type SetupLoad,
	type SponsorSetup,
	sentFields,
	toolHint,
	toolMissing,
} from "./setup";

const BASE = "https://api.example.test";
const TOOL = { id: "a".repeat(24), name: "Vector" };

function answering(answer: Response | Error) {
	const calls: { init?: RequestInit; url: string }[] = [];
	return {
		calls,
		fetcher: (url: string, init?: RequestInit) => {
			calls.push({ init, url });
			return answer instanceof Error
				? Promise.reject(answer)
				: Promise.resolve(answer);
		},
	};
}

describe("what the setup link is for", () => {
	test("is read with the token of the link", async () => {
		const setup = { slot: "starter", kind: "mcp", entry: null };
		const { calls, fetcher } = answering(Response.json(setup));
		expect(await loadSetup({ base: BASE, fetcher, token: "a b&c" })).toEqual({
			setup,
			state: "ready",
		});
		expect(calls[0]?.url).toBe(
			`${BASE}/api/sponsorships/onboard?token=a%20b%26c`
		);
	});

	test("tells a link nobody knows from an ended place and a failure", async () => {
		const answers: [Response | Error, SetupLoad["state"]][] = [
			[Response.json({ error: "Invalid token" }, { status: 404 }), "unknown"],
			[Response.json({ error: "It has ended." }, { status: 409 }), "ended"],
			// A server that does not have this address yet says nothing about
			// the link, so a sponsor who paid is not told it is invalid.
			[new Response("404 Not Found", { status: 404 }), "failed"],
			[Response.json({ error: "Broken" }, { status: 500 }), "failed"],
			[new Response("<html>", { status: 200 }), "failed"],
			[new TypeError("Failed to fetch"), "failed"],
		];
		for (const [answer, state] of answers) {
			const { fetcher } = answering(answer);
			const load = await loadSetup({ base: BASE, fetcher, token: "t" });
			expect(load.state).toBe(state);
		}
	});
});

describe("whether the form asks for a tool", () => {
	const place = (slot: string): SponsorSetup => ({
		entry: null,
		kind: null,
		slot,
	});

	test("only for a place that shows one, until it is picked or not listed", () => {
		expect(toolMissing(place("starter"), null, false)).toBe(true);
		expect(toolMissing(place("spotlight"), null, false)).toBe(true);
		expect(toolMissing(place("platinum"), null, false)).toBe(false);
		expect(toolMissing(place("starter"), TOOL, false)).toBe(false);
		expect(toolMissing(place("starter"), null, true)).toBe(false);
	});

	test("names the list the place is in", () => {
		expect(toolHint({ kind: "mcp" })).toContain("“MCP servers”");
		expect(toolHint({ kind: null })).toBe(
			"Type its name and pick it from the list."
		);
	});
});

describe("the details of the form", () => {
	const saved = {
		companyName: "Vector Co",
		logoUrl: "https://vector.example.test/logo.png",
		websiteUrl: "https://vector.example.test",
	};

	test("open as the sponsor saved them", () => {
		expect(firstForm({ saved })).toEqual({
			adCopy: "",
			ctaText: "",
			ctaUrl: "",
			...saved,
		});
		expect(firstForm({}).companyName).toBe("");
	});

	test("are sent trimmed, without the empty ones", () => {
		expect(
			sentFields({
				...firstForm({}),
				companyName: " Vector Co ",
				ctaText: "  ",
				websiteUrl: "https://vector.example.test",
			})
		).toEqual({
			companyName: "Vector Co",
			websiteUrl: "https://vector.example.test",
		});
	});

	test("take a saved one back when it was emptied", () => {
		expect(
			sentFields({ ...firstForm({ saved }), logoUrl: " " }, saved)
		).toEqual({
			companyName: "Vector Co",
			logoUrl: null,
			websiteUrl: "https://vector.example.test",
		});
	});
});
