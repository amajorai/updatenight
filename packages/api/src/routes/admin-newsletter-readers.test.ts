// The admin newsletter route: readers, the CSV, imports and the CSV stream.
import { beforeEach, describe, expect, it } from "bun:test";
import {
	answers,
	audits,
	call,
	called,
	GONE_ID,
	PENDING_ID,
	READER_ID,
	readers,
	resetAdminNewsletter,
	SubscriberImportError,
	SubscriberImportStoppedError,
	UNKNOWN_ID,
} from "./admin-newsletter.fixtures.ts";

beforeEach(resetAdminNewsletter);

describe("subscribers", () => {
	it("lists with a search, a status and a page", async () => {
		const response = await call(
			"/newsletter/subscribers?q=ann&status=active&page=2"
		);
		expect(response.status).toBe(200);
		expect(called("listSubscribers")).toEqual([
			{ q: "ann", status: "active", page: 2 },
		]);
		expect((await call("/newsletter/subscribers?status=gone")).status).toBe(
			400
		);
		expect((await call("/newsletter/subscribers?page=0")).status).toBe(400);
	});

	it("downloads the CSV as a file that is never stored", async () => {
		const response = await call("/newsletter/subscribers.csv");
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe(
			"text/csv; charset=utf-8"
		);
		expect(response.headers.get("content-disposition")).toStartWith(
			'attachment; filename="update-night-subscribers-'
		);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(await response.text()).toBe(
			"address,status\r\nann@example.com,active\r\n"
		);
		expect(audits[0]?.action).toBe("newsletter.subscribers.export");
	});

	it("removes a reader, never adds or brings one back", async () => {
		const removed = await call(`/newsletter/subscribers/${READER_ID}`, {
			method: "PATCH",
			body: { status: "unsubscribed" },
		});
		expect(removed.status).toBe(200);
		expect(await removed.json()).toEqual({ ok: true, status: "unsubscribed" });
		// The removal is the scraper's (reader-writes.ts), not a write of the
		// route's own: it is the one place that knows what leaving writes.
		expect(called("removeReader")).toEqual([READER_ID]);
		expect(readers[0]?.status).toBe("unsubscribed");
		expect(readers[0]?.unsubscribedAt).toBeInstanceOf(Date);
		expect(audits[0]).toMatchObject({
			action: "newsletter.subscriber.remove",
			targetId: READER_ID,
		});
		for (const status of ["active", "pending"]) {
			const refused = await call(`/newsletter/subscribers/${READER_ID}`, {
				method: "PATCH",
				body: { status },
			});
			expect(refused.status).toBe(400);
		}
		expect(readers[0]?.status).toBe("unsubscribed");
	});

	it("removes a reader who never confirmed with the no kept", async () => {
		const removed = await call(`/newsletter/subscribers/${PENDING_ID}`, {
			method: "PATCH",
			body: { status: "unsubscribed" },
		});
		expect(removed.status).toBe(200);
		expect(called("removeReader")).toEqual([PENDING_ID]);
		// What the scraper's removal writes for a pending reader: without the
		// refusal the next stranger at the form would bring the address back.
		expect(readers[2]).toMatchObject({ status: "unsubscribed" });
		expect(readers[2]?.confirmRefusedAt).toBeInstanceOf(Date);
		expect(audits[0]).toMatchObject({
			action: "newsletter.subscriber.remove",
			targetId: PENDING_ID,
		});
	});

	it("leaves a bounced reader as it is and 404s an unknown one", async () => {
		const body = { status: "unsubscribed" };
		expect(
			(
				await call(`/newsletter/subscribers/${GONE_ID}`, {
					method: "PATCH",
					body,
				})
			).status
		).toBe(409);
		expect(called("removeReader")).toEqual([GONE_ID]);
		expect(audits).toHaveLength(0);
		expect(readers[1]?.status).toBe("bounced");
		expect(
			(
				await call(`/newsletter/subscribers/${UNKNOWN_ID}`, {
					method: "PATCH",
					body,
				})
			).status
		).toBe(404);
	});
});

describe("imports", () => {
	it("checks a file in a dry run and writes it in a run, logging each", async () => {
		const csv = "a@example.com\nb@example.com";
		const dry = await call("/newsletter/import", {
			method: "POST",
			body: { csv, source: "substack", dryRun: true },
		});
		expect(dry.status).toBe(200);
		expect(await dry.json()).toEqual({
			dryRun: true,
			mail: "none",
			total: 2,
			added: 2,
			existing: 0,
			unsubscribed: 0,
			invalid: 0,
			confirmationsQueued: 0,
		});
		expect(called("importSubscribers")?.slice(1)).toEqual([
			"substack",
			{ dryRun: true, mail: "none" },
		]);
		expect(audits[0]).toMatchObject({
			action: "newsletter.import.dry-run",
			meta: { source: "substack", added: 2, characters: csv.length },
		});
		const run = await call("/newsletter/import", {
			method: "POST",
			body: { csv, source: "substack", dryRun: false, mail: "confirm" },
		});
		expect(run.status).toBe(200);
		expect(
			((await run.json()) as { confirmationsQueued: number })
				.confirmationsQueued
		).toBe(2);
		expect(audits[1]).toMatchObject({
			action: "newsletter.import",
			meta: { source: "substack", mail: "confirm", added: 2 },
		});
		expect(JSON.stringify(audits)).not.toContain("a@example.com");
	});

	it("answers 400 for a file that cannot be read or a wrong request", async () => {
		answers.importError = new SubscriberImportError(
			'The file has no "email" column'
		);
		const unreadable = await call("/newsletter/import", {
			method: "POST",
			body: { csv: "name\nAnn", source: "admin", dryRun: true },
		});
		expect(unreadable.status).toBe(400);
		expect(await unreadable.json()).toEqual({
			error: 'The file has no "email" column',
		});
		answers.importError = null;
		for (const body of [
			{ csv: "a@example.com", source: "waitlist", dryRun: true },
			{ csv: "", source: "admin", dryRun: true },
			{ source: "admin", dryRun: true },
			// A run must say whether it is a dry run.
			{ csv: "a@example.com", source: "admin" },
			{ csv: "a@example.com", source: "admin", dryRun: false, mail: "welcome" },
		]) {
			const refused = await call("/newsletter/import", {
				method: "POST",
				body,
			});
			expect(refused.status).toBe(400);
		}
		expect(called("importSubscribers")).toBeUndefined();
	});

	it("never answers or logs an address of the file", async () => {
		const address = "made-up.reader@example.com";
		// A refused body: the validator's own answer would quote the value.
		const refused = await call("/newsletter/import", {
			method: "POST",
			body: { csv: address, source: address, dryRun: true },
		});
		expect(refused.status).toBe(400);
		expect(await refused.text()).toBe('{"error":"Invalid request"}');
		// A run that stops at the database: one audit line, counts only.
		answers.importStopped = new SubscriberImportStoppedError(3);
		const stopped = await call("/newsletter/import", {
			method: "POST",
			body: { csv: address, source: "substack", dryRun: false },
		});
		expect(stopped.status).toBe(503);
		expect(await stopped.text()).not.toContain(address);
		expect(audits).toEqual([
			expect.objectContaining({
				action: "newsletter.import.stopped",
				meta: {
					source: "substack",
					characters: address.length,
					dryRun: false,
					mail: "none",
					written: 3,
				},
			}),
		]);
		expect(JSON.stringify(audits)).not.toContain(address);
	});

	it("asks the site's old waitlist to confirm, dry or not, logging each", async () => {
		const dry = await call("/newsletter/import/waitlist", {
			method: "POST",
			body: { dryRun: true },
		});
		expect(dry.status).toBe(200);
		expect(await dry.json()).toMatchObject({
			dryRun: true,
			mail: "confirm",
			added: 1,
			existing: 3,
			confirmationsQueued: 1,
		});
		expect(called("importWaitlist")).toEqual([{ dryRun: true }]);
		const run = await call("/newsletter/import/waitlist", {
			method: "POST",
			body: { dryRun: false },
		});
		expect(run.status).toBe(200);
		expect(audits.map((line) => line.action)).toEqual([
			"newsletter.import.dry-run",
			"newsletter.import",
		]);
		expect(audits[1]?.meta).toMatchObject({
			source: "waitlist",
			mail: "confirm",
			added: 1,
			confirmationsQueued: 1,
		});
		// A run takes no list and no mail choice from the request.
		for (const body of [
			{},
			{ dryRun: false, mail: "none" },
			{ dryRun: "no" },
		]) {
			const refused = await call("/newsletter/import/waitlist", {
				method: "POST",
				body,
			});
			expect(refused.status).toBe(400);
			expect(await refused.text()).toBe('{"error":"Invalid request"}');
		}
	});

	it("answers a waitlist run that stops at the database in counts, with its line", async () => {
		answers.importStopped = new SubscriberImportStoppedError(0);
		const stopped = await call("/newsletter/import/waitlist", {
			method: "POST",
			body: { dryRun: false },
		});
		expect(stopped.status).toBe(503);
		expect(await stopped.json()).toEqual({
			error: "The import stopped at the database with 0 written",
		});
		expect(audits).toEqual([
			expect.objectContaining({
				action: "newsletter.import.stopped",
				meta: {
					source: "waitlist",
					dryRun: false,
					mail: "confirm",
					written: 0,
				},
			}),
		]);
	});
});
