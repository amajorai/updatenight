import { describe, expect, it } from "bun:test";
import { orThrow } from "./action-result.ts";
import { startTrigger, triggerNotice } from "./scrape.ts";

describe("Scrape all", () => {
	it("says that a job started, with the counts it got", async () => {
		const outcome = await startTrigger("discord", () =>
			Promise.resolve({ jobId: "job-1", newUrls: 0, total: 12 })
		);

		expect(outcome.ok).toBe(true);
		expect(triggerNotice(outcome)).toBe(
			"job started · 12 URLs · 0 new. Processing in the background. Refresh to check."
		);
	});

	it("says that no job started, and why, when the call fails", async () => {
		const outcome = await startTrigger("github", () =>
			Promise.reject(new Error("GitHub is not set up."))
		);

		expect(outcome).toEqual({
			error: "GitHub is not set up.",
			kind: "github",
			ok: false,
		});
		expect(triggerNotice(outcome)).toBe(
			"job did not start. GitHub is not set up."
		);
	});
});

describe("orThrow", () => {
	it("hands on what the write returned", () => {
		const result = { jobId: "job-1", ok: true };
		expect(orThrow<{ jobId: string }>(result, "Failed").jobId).toBe("job-1");
	});

	it("throws the reason of a refused write", () => {
		expect(() =>
			orThrow({ error: "The address is not public.", ok: false }, "Failed")
		).toThrow("The address is not public.");
		expect(() => orThrow({ ok: false }, "Failed")).toThrow("Failed");
	});
});
