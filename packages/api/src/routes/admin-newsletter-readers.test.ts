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
	streamOf,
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
	it("imports pasted text with its source and logs the counts", async () => {
		const response = await call("/newsletter/import", {
			method: "POST",
			body: { csv: "a@example.com\nb@example.com", source: "substack" },
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			total: 2,
			imported: 2,
			existing: 0,
			invalid: 0,
			skipped: 0,
		});
		expect(called("importSubscribers")?.[1]).toBe("substack");
		expect(audits[0]).toMatchObject({
			action: "newsletter.import",
			meta: { source: "substack", imported: 2 },
		});
	});

	it("answers 400 for a file that cannot be read or a wrong source", async () => {
		answers.importError = new SubscriberImportError(
			'The file has no "email" column'
		);
		const unreadable = await call("/newsletter/import", {
			method: "POST",
			body: { csv: "name\nAnn", source: "admin" },
		});
		expect(unreadable.status).toBe(400);
		expect(await unreadable.json()).toEqual({
			error: 'The file has no "email" column',
		});
		answers.importError = null;
		for (const body of [
			{ csv: "a@example.com", source: "waitlist" },
			{ csv: "", source: "admin" },
			{ source: "admin" },
		]) {
			const refused = await call("/newsletter/import", {
				method: "POST",
				body,
			});
			expect(refused.status).toBe(400);
		}
		expect(called("importSubscribers")).toBeUndefined();
	});

	it("imports the site's old waitlist", async () => {
		const response = await call("/newsletter/import/waitlist", {
			method: "POST",
		});
		expect(response.status).toBe(200);
		expect(((await response.json()) as { existing: number }).existing).toBe(3);
		expect(audits[0]?.meta).toMatchObject({ source: "waitlist", imported: 1 });
	});
});

describe("streamOf", () => {
	it("errors the stream when the lines fail part way", async () => {
		async function* failing() {
			yield "a\r\n";
			// The database cursor fails while it reads the next batch.
			await Promise.resolve();
			throw new Error("cursor lost");
		}
		const reader = streamOf(failing()).getReader();
		expect((await reader.read()).done).toBe(false);
		await expect(reader.read()).rejects.toThrow("cursor lost");
	});
});
