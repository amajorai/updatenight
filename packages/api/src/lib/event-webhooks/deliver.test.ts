import { describe, expect, it, mock } from "bun:test";
import {
	type ClaimedDelivery,
	type DeliverDeps,
	type DeliverStore,
	type DeliveryResult,
	deliverWaiting,
	MAX_ATTEMPTS,
	MAX_FAILURES_IN_A_ROW,
	type PostWebhook,
	RETRY_WAITS_MS,
	resultOf,
} from "./deliver.ts";
import { sealWebhookSecret, signatureHeader } from "./signing.ts";

const NOW = new Date("2026-12-30T12:00:00Z");
const KEY = "k".repeat(32);
const SECRET = "whsec_test";
const DAY_MS = 24 * 60 * 60 * 1000;

interface Row extends ClaimedDelivery {
	result?: DeliveryResult;
}

function row(id: string, subscriptionId = "w1", attempts = 0): Row {
	return {
		attempts,
		body: `{"id":"${id}"}`,
		event: "news.published",
		id,
		subscriptionId,
	};
}

function setup(rows: Row[], post: PostWebhook) {
	const claimed = new Set<string>();
	const failures = new Map<string, number>();
	const off = new Set<string>();
	const store: DeliverStore = {
		addFailure: (id, limit) => {
			const count = (failures.get(id) ?? 0) + 1;
			failures.set(id, count);
			if (count >= limit) {
				off.add(id);
			}
			return Promise.resolve(count >= limit);
		},
		claimDelivery: ({ skip }) => {
			const next = rows.find(
				({ id, subscriptionId }) =>
					!(claimed.has(id) || skip.includes(subscriptionId))
			);
			if (!next) {
				return Promise.resolve(null);
			}
			claimed.add(next.id);
			next.attempts += 1;
			return Promise.resolve({ ...next });
		},
		clearFailures: (id) => {
			failures.delete(id);
			return Promise.resolve();
		},
		saveResult: (id, result) => {
			const found = rows.find((entry) => entry.id === id);
			if (found) {
				found.result = result;
			}
			return Promise.resolve();
		},
		webhook: (id) =>
			Promise.resolve({
				active: !off.has(id),
				secret: sealWebhookSecret(SECRET, KEY),
				url: `https://${id}.example.com/hook`,
			}),
	};
	const deps: DeliverDeps = { now: () => NOW, post, secretKey: KEY, store };
	return { deps, failures, off, rows };
}

describe("when a try is made again", () => {
	it("tries six times over about a day, then gives up", () => {
		expect(MAX_ATTEMPTS).toBe(6);
		const total = RETRY_WAITS_MS.reduce((sum, wait) => sum + wait, 0);
		expect(total).toBeGreaterThan(DAY_MS * 0.9);
		expect(total).toBeLessThan(DAY_MS * 1.2);
		expect([...RETRY_WAITS_MS]).toEqual(
			RETRY_WAITS_MS.toSorted((a, b) => a - b)
		);
		expect(resultOf(500, 1, NOW)).toEqual({
			nextTryAt: new Date(NOW.getTime() + 60_000),
			responseCode: 500,
			status: "pending",
		});
		expect(resultOf(null, MAX_ATTEMPTS, NOW)).toEqual({
			nextTryAt: null,
			responseCode: null,
			status: "failed",
		});
	});

	it("counts any 2xx as delivered and a redirect as a failure", () => {
		expect(resultOf(204, 1, NOW).status).toBe("delivered");
		expect(resultOf(302, 1, NOW).status).toBe("pending");
		expect(resultOf(410, 1, NOW).status).toBe("pending");
	});
});

describe("sending what is due", () => {
	it("takes nothing new once the server stops", async () => {
		// More webhooks than are sent to at once.
		const ids = Array.from({ length: 20 }, (_, i) => `d${i}`);
		let stopping = false;
		const post = mock<PostWebhook>(() => {
			stopping = true;
			return Promise.resolve(200);
		});
		const { deps, rows } = setup(
			ids.map((id) => row(id, `w-${id}`)),
			post
		);
		const first = await deliverWaiting({ ...deps, stopping: () => stopping });
		expect(first.delivered).toBeGreaterThan(0);
		expect(first.delivered).toBeLessThan(ids.length);
		// What was sent is also written down.
		expect(rows.filter(({ result }) => result)).toHaveLength(first.delivered);
		const second = await deliverWaiting(deps);
		expect(first.delivered + second.delivered).toBe(ids.length);
		expect(post).toHaveBeenCalledTimes(ids.length);
	});

	it("sends each delivery once, signed with the opened secret", async () => {
		const post = mock<PostWebhook>(async () => 200);
		const { deps, rows } = setup([row("a"), row("b")], post);
		expect(await deliverWaiting(deps)).toEqual({
			delivered: 2,
			failed: 0,
			turnedOff: 0,
		});
		expect(post).toHaveBeenCalledTimes(2);
		const [sent] = post.mock.calls[0] ?? [];
		expect(sent?.url).toBe("https://w1.example.com/hook");
		expect(sent?.body).toBe('{"id":"a"}');
		expect(sent?.headers["UpdateNight-Signature"]).toBe(
			signatureHeader(SECRET, '{"id":"a"}', NOW.getTime() / 1000)
		);
		expect(rows.map(({ result }) => result?.status)).toEqual([
			"delivered",
			"delivered",
		]);
	});

	it("leaves a webhook that fails alone for this run, and sends the others", async () => {
		const post = mock<PostWebhook>(({ url }) =>
			url.includes("w1")
				? Promise.reject(new Error("timeout"))
				: Promise.resolve(200)
		);
		const { deps, rows } = setup([row("a"), row("b"), row("c", "w2")], post);
		await deliverWaiting(deps);
		expect(rows[0]?.result?.status).toBe("pending");
		expect(rows[2]?.result?.status).toBe("delivered");
	});

	it("turns a webhook off after too many given up in a row", async () => {
		const { deps, failures, off } = setup(
			[row("a", "w1", MAX_ATTEMPTS - 1)],
			async () => 500
		);
		failures.set("w1", MAX_FAILURES_IN_A_ROW - 1);
		expect(await deliverWaiting(deps)).toEqual({
			delivered: 0,
			failed: 1,
			turnedOff: 1,
		});
		expect(off.has("w1")).toBe(true);
	});

	it("forgets earlier failures after a delivery, and sends nothing while off", async () => {
		const post = mock<PostWebhook>(async () => 200);
		const { deps, failures, off, rows } = setup(
			[row("a"), row("b", "w2")],
			post
		);
		failures.set("w1", 3);
		off.add("w2");
		await deliverWaiting(deps);
		expect(failures.has("w1")).toBe(false);
		expect(post).toHaveBeenCalledTimes(1);
		expect(rows[1]?.result?.status).toBe("failed");
	});
});
