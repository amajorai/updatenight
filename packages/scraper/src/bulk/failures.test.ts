import { describe, expect, test } from "bun:test";
import { MAX_ATTEMPTS } from "./deps.ts";
import {
	failureAction,
	groupFailures,
	hostOf,
	runFailures,
} from "./failures.ts";
import { FakeCollection } from "./fake-store.ts";
import { GITHUB_STARS_CHANNEL } from "./shares.ts";

const UNREADABLE =
	"extract: page unreadable and no shared context (Component page returned HTTP 403)";
const UNREADABLE_TIMEOUT =
	"extract: page unreadable and no shared context (The operation timed out.)";

function star(url: string, lastError: string) {
	return {
		kind: "github",
		url,
		failed: true,
		attempts: MAX_ATTEMPTS,
		lastError,
		processed: false,
		triage: { type: "catalog", kind: "tool" },
		rawPayload: { channelName: GITHUB_STARS_CHANNEL },
	};
}

describe("hostOf and failureAction", () => {
	test("hosts only, without www", () => {
		expect(hostOf("https://www.acme.dev/private/path?q=1")).toBe("acme.dev");
		expect(hostOf("not a url")).toBe("no url");
		expect(hostOf(undefined)).toBe("no url");
	});

	test("item causes are skipped, transient and unknown ones retried", () => {
		expect(failureAction(UNREADABLE)).toBe("skip");
		expect(failureAction("triage: no answer for this item")).toBe("skip");
		expect(failureAction(UNREADABLE_TIMEOUT)).toBe("retry");
		expect(failureAction("extract: disk full")).toBe("retry");
		expect(failureAction(undefined)).toBe("retry");
	});
});

test("groupFailures counts by stage, cause, kind and host, largest first", () => {
	expect(
		groupFailures([
			{
				_id: 1,
				kind: "telegram",
				url: "https://x.com/a/1",
				lastError: UNREADABLE,
			},
			{
				_id: 2,
				kind: "telegram",
				url: "https://x.com/b/2",
				lastError: UNREADABLE,
			},
			{
				_id: 3,
				kind: "github",
				url: "https://github.com/acme/tool",
				lastError: UNREADABLE_TIMEOUT,
			},
		])
	).toEqual([
		{
			stage: "extract",
			cause: "unreadable-no-context",
			action: "skip",
			kind: "telegram",
			host: "x.com",
			count: 2,
		},
		{
			stage: "extract",
			cause: "unreadable-no-context (timeout)",
			action: "retry",
			kind: "github",
			host: "github.com",
			count: 1,
		},
	]);
});

describe("runFailures", () => {
	function seeded() {
		const RawSource = new FakeCollection("raw", [["kind", "url"]]);
		const skip = RawSource.seed(
			star("https://github.com/acme/gone", UNREADABLE)
		);
		const retry = RawSource.seed(
			star("https://github.com/acme/slow", UNREADABLE_TIMEOUT)
		);
		const other = RawSource.seed(
			star("https://github.com/acme/x", "extract: disk full")
		);
		// Not a bulk row: an old one-at-a-time GitHub import.
		RawSource.seed({
			...star("https://github.com/acme/legacy", UNREADABLE),
			rawPayload: { channelName: "legacy" },
		});
		RawSource.seed({
			...star("https://github.com/acme/ok", ""),
			failed: false,
		});
		return { RawSource, skip, retry, other };
	}

	test("without --resolve it only reports, with hosts and no paths", async () => {
		const { RawSource } = seeded();
		const lines: string[] = [];
		const result = await runFailures(RawSource, { resolve: false }, (line) =>
			lines.push(line)
		);
		expect(result).toEqual({ failed: 3, skipped: 0, retried: 0 });
		expect(RawSource.updates).toEqual([]);
		expect(lines[0]).toBe("failures: 3 failed rows");
		expect(lines).toContain(
			"failures: 1 extract unreadable-no-context github github.com -> skip"
		);
		expect(lines.join("\n")).not.toContain("acme");
	});

	test("--resolve skips item causes with the reason and gives the rest one more try", async () => {
		const { RawSource, skip, retry, other } = seeded();
		const result = await runFailures(
			RawSource,
			{ resolve: true },
			() => undefined
		);
		expect(result).toEqual({ failed: 3, skipped: 1, retried: 2 });
		expect(RawSource.byId(skip)).toMatchObject({
			failed: false,
			processed: true,
			lastError: UNREADABLE,
			triage: {
				type: "skip",
				skipReason: `page unreadable and nothing was shared about it (gave up after ${MAX_ATTEMPTS} tries)`,
			},
		});
		for (const id of [retry, other]) {
			expect(RawSource.byId(id)).toMatchObject({
				failed: false,
				processed: false,
				attempts: MAX_ATTEMPTS - 1,
				triage: { type: "catalog" },
			});
		}
		expect(await RawSource.countDocuments({ failed: true })).toBe(1);
	});
});
