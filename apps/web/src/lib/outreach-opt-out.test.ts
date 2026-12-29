import { describe, expect, test } from "bun:test";
import { fakeFetch } from "../testing/fake-fetch";
import { getOutreachOptOut, stopOutreachMail } from "./outreach-opt-out";

const SERVER = "https://api.example.test";
const TOKEN = "tok/en+with=odd&chars";
const { answer, calls } = fakeFetch({ serverUrl: SERVER });

describe("the opt-out link of an outreach mail", () => {
	test("is looked up without cookies and without a change", async () => {
		answer(() => Response.json({ unsubscribed: false }));

		expect(await getOutreachOptOut(TOKEN)).toEqual({
			data: { unsubscribed: false },
			ok: true,
		});
		expect(calls[0]?.url).toBe(
			`${SERVER}/api/outreach/opt-out/unsubscribe?token=${encodeURIComponent(TOKEN)}`
		);
		expect(calls[0]?.init?.method).toBeUndefined();
		expect(calls[0]?.init?.credentials).toBe("omit");
		expect(calls[0]?.init?.referrerPolicy).toBe("no-referrer");
	});

	test("stops the mails with a post that keeps the token out of the address", async () => {
		answer(() => Response.json({ unsubscribed: true }));

		expect(await stopOutreachMail(TOKEN)).toEqual({
			data: { unsubscribed: true },
			ok: true,
		});
		expect(calls[0]?.url).toBe(`${SERVER}/api/outreach/opt-out/unsubscribe`);
		expect(calls[0]?.init?.method).toBe("POST");
		expect(calls[0]?.init?.body).toBe(JSON.stringify({ token: TOKEN }));
	});

	test("says why it did not work", async () => {
		answer(() => Response.json({ reason: "invalid" }, { status: 400 }));
		expect(await getOutreachOptOut(TOKEN)).toEqual({
			ok: false,
			reason: "invalid",
		});

		answer(() => {
			throw new TypeError("network");
		});
		expect(await stopOutreachMail(TOKEN)).toEqual({
			ok: false,
			reason: "unavailable",
		});

		answer(() => Response.json({ ok: true }));
		expect(await stopOutreachMail(TOKEN)).toEqual({
			ok: false,
			reason: "error",
		});
	});
});
