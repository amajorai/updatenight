import { afterEach, describe, expect, test } from "bun:test";
import { forgetLiveState, myNewsletter } from "@/src/lib/live-state";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { loadMyNewsletter } from "./use-member-digest";

const { answer, calls } = fakeFetch({ serverUrl: "https://api.example.test" });
const SETTINGS = { dailyAvailable: false, preferences: null };

afterEach(forgetLiveState);

describe("loadMyNewsletter", () => {
	test("a failed read says why and is not kept: the next one asks again", async () => {
		answer(() => Response.json({ error: "no" }, { status: 503 }));
		expect(await loadMyNewsletter("u1")).toEqual({
			ok: false,
			reason: "unavailable",
		});
		expect(myNewsletter.get("me")).toBeUndefined();

		answer(() => Response.json(SETTINGS));
		expect(await loadMyNewsletter("u1")).toEqual({ ok: true, data: SETTINGS });
		expect(myNewsletter.get("me")).toEqual(SETTINGS);
	});

	test("a session that ended is told apart from settings that cannot be read", async () => {
		answer(() => Response.json({ error: "no" }, { status: 401 }));
		expect(await loadMyNewsletter("u2")).toEqual({
			ok: false,
			reason: "signed-out",
		});
	});

	test("fields that ask at once share one read, and a later one the copy", async () => {
		answer(() => Response.json(SETTINGS));
		const before = calls.length;
		await Promise.all([loadMyNewsletter("u3"), loadMyNewsletter("u3")]);
		expect(await loadMyNewsletter("u3")).toEqual({ ok: true, data: SETTINGS });
		expect(calls.length - before).toBe(1);
	});
});
