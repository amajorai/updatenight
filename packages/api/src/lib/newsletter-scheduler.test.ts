import { describe, expect, it } from "bun:test";
import {
	ALERT_REPEAT_MS,
	scheduleOffWarning,
	startNewsletterInServer,
	teamAlerter,
} from "./newsletter-scheduler.ts";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("scheduleOffWarning", () => {
	const prod = { NODE_ENV: "production", NEWSLETTER_PUBLIC_ENABLED: "true" };

	it("warns when a public production server has the schedule off", () => {
		expect(scheduleOffWarning(prod)).toContain("NEWSLETTER_ENABLED");
	});

	it("is quiet when a switch is set, off production, or pages are private", () => {
		expect(
			scheduleOffWarning({ ...prod, NEWSLETTER_ENABLED: "true" })
		).toBeNull();
		expect(
			scheduleOffWarning({ ...prod, NEWSLETTER_SEND_ENABLED: "true" })
		).toBeNull();
		expect(scheduleOffWarning({ ...prod, NODE_ENV: "development" })).toBeNull();
		expect(
			scheduleOffWarning({ ...prod, NEWSLETTER_PUBLIC_ENABLED: "false" })
		).toBeNull();
	});
});

describe("startNewsletterInServer", () => {
	it("alerts the team when the schedule is off on production", async () => {
		const alerts: string[] = [];
		await startNewsletterInServer(
			{ NODE_ENV: "production", NEWSLETTER_PUBLIC_ENABLED: "true" },
			(subject) => alerts.push(subject)
		);
		expect(alerts).toEqual(["Newsletter schedule is off"]);
	});

	it("does nothing on a server without the newsletter", async () => {
		const alerts: string[] = [];
		await startNewsletterInServer({ NODE_ENV: "test" }, (subject) =>
			alerts.push(subject)
		);
		expect(alerts).toEqual([]);
	});
});

describe("teamAlerter", () => {
	it("sends a subject once per repeat window", async () => {
		let at = 0;
		const sent: string[] = [];
		const alert = teamAlerter({
			log: () => undefined,
			now: () => at,
			send: (notice) => {
				sent.push(notice.subject);
				return Promise.resolve();
			},
		});
		alert("Newsletter weekly-2026-12-19 is overdue", "late");
		alert("Newsletter weekly-2026-12-19 is overdue", "late");
		alert("Newsletter tick failed", "db");
		at += ALERT_REPEAT_MS;
		alert("Newsletter weekly-2026-12-19 is overdue", "late");
		await flush();
		expect(sent).toEqual([
			"[Update Night] Newsletter weekly-2026-12-19 is overdue",
			"[Update Night] Newsletter tick failed",
			"[Update Night] Newsletter weekly-2026-12-19 is overdue",
		]);
	});

	it("tries again on the next tick when the send failed", async () => {
		let at = 0;
		let down = true;
		const sent: string[] = [];
		const alert = teamAlerter({
			log: () => undefined,
			now: () => at,
			send: (notice) => {
				if (down) {
					return Promise.reject(new Error("useSend down"));
				}
				sent.push(notice.subject);
				return Promise.resolve();
			},
		});
		alert("Newsletter tick failed", "db");
		await flush();
		down = false;
		at += 5 * 60 * 1000;
		alert("Newsletter tick failed", "db");
		await flush();
		alert("Newsletter tick failed", "db");
		await flush();
		expect(sent).toEqual(["[Update Night] Newsletter tick failed"]);
	});

	it("logs a failed send instead of throwing", async () => {
		const lines: string[] = [];
		const alert = teamAlerter({
			log: (line) => lines.push(line),
			send: () => Promise.reject(new Error("useSend down")),
		});
		alert("Newsletter tick failed", "db");
		await flush();
		expect(lines).toEqual([
			"team alert NOT sent (Newsletter tick failed): useSend down",
		]);
	});
});
