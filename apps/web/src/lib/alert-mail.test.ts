import { describe, expect, test } from "bun:test";
import { fakeFetch } from "../testing/fake-fetch";
import {
	getAlertEmailLink,
	readAlertEmailLink,
	turnOffAlertEmail,
} from "./alert-mail";

const SERVER = "https://api.example.test";
const TOKEN = "tok/en+with=odd&chars";
const { answer, calls } = fakeFetch({ serverUrl: SERVER });

describe("the unsubscribe link of an alert mail", () => {
	test("is looked up without cookies and without a change", async () => {
		answer(() => Response.json({ type: "reply", unsubscribed: false }));

		expect(await getAlertEmailLink(TOKEN)).toEqual({
			data: { type: "reply", unsubscribed: false },
			ok: true,
		});
		expect(calls[0]?.url).toBe(
			`${SERVER}/api/alerts/email/unsubscribe?token=${encodeURIComponent(TOKEN)}`
		);
		expect(calls[0]?.init?.method).toBeUndefined();
		expect(calls[0]?.init?.credentials).toBe("omit");
		expect(calls[0]?.init?.referrerPolicy).toBe("no-referrer");
	});

	test("turns the mails off with a post that keeps the token out of the address", async () => {
		answer(() => Response.json({ type: "follow", unsubscribed: true }));

		expect(await turnOffAlertEmail(TOKEN)).toEqual({
			data: { type: "follow", unsubscribed: true },
			ok: true,
		});
		expect(calls[0]?.url).toBe(`${SERVER}/api/alerts/email/unsubscribe`);
		expect(calls[0]?.init?.method).toBe("POST");
		expect(calls[0]?.init?.body).toBe(JSON.stringify({ token: TOKEN }));
	});

	test("says why it did not work", async () => {
		answer(() => Response.json({ reason: "invalid" }, { status: 400 }));
		expect(await getAlertEmailLink(TOKEN)).toEqual({
			ok: false,
			reason: "invalid",
		});

		answer(() => {
			throw new TypeError("network");
		});
		expect(await turnOffAlertEmail(TOKEN)).toEqual({
			ok: false,
			reason: "unavailable",
		});

		answer(() => Response.json({ type: "digest", unsubscribed: true }));
		expect(await getAlertEmailLink(TOKEN)).toEqual({
			ok: false,
			reason: "error",
		});
	});

	test("takes an answer in its own shape only", () => {
		expect(readAlertEmailLink({ type: "reply" })).toBeNull();
		expect(readAlertEmailLink(null)).toBeNull();
	});
});
