// Tells a page that hangs from one that is only slow. Every step has a hard
// time limit of its own, because a page whose main thread is stuck answers
// nothing, not even the question whether it is stuck.

import assert from "node:assert/strict";

/** A step a person makes: no longer than this, or the page hangs. */
const STEP_MS = 25_000;
/** The page answers a simple question in this time after every step. */
const ANSWER_MS = 8000;
/** How long a page may take to stop asking for things after its visit. */
const SETTLE_MS = 30_000;

/** Fails when `work` takes longer than `ms`; the work itself may go on. */
export async function within(ms, what, work) {
	let timer;
	const late = new Promise((_resolve, reject) => {
		timer = setTimeout(
			() => reject(new Error(`FROZEN: ${what} took over ${ms} ms`)),
			ms
		);
	});
	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Counts what the page does, from before its first script: React's commits
 * (through the hook React offers to its developer tools), the changes to the
 * page, and the longest time the main thread was away.
 */
function installWatch() {
	const seen = { changes: 0, commits: 0, gap: 0 };
	window.__watch = seen;
	window.__REACT_DEVTOOLS_GLOBAL_HOOK__ ??= {
		inject: () => 1,
		onCommitFiberRoot: () => undefined,
		onCommitFiberUnmount: () => undefined,
		onScheduleFiberRoot: () => undefined,
		renderers: new Map(),
		supportsFiber: true,
	};
	const hook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__;
	const commit = hook.onCommitFiberRoot;
	hook.onCommitFiberRoot = (...args) => {
		seen.commits += 1;
		return commit?.apply(hook, args);
	};
	new MutationObserver((records) => {
		seen.changes += records.length;
	}).observe(document, {
		attributes: true,
		characterData: true,
		childList: true,
		subtree: true,
	});
	let last = performance.now();
	setInterval(() => {
		const now = performance.now();
		seen.gap = Math.max(seen.gap, now - last);
		last = now;
	}, 25);
}

/** Watches a page; call it before the first visit. */
export async function watchPage(page) {
	const requests = [];
	page.on("request", (request) => {
		const { pathname, search } = new URL(request.url());
		if (pathname.startsWith("/api/")) {
			requests.push(`${request.method()} ${pathname}${search}`);
		}
	});
	await page.addInitScript(installWatch);

	/** Counts since `reset`, from a main thread that still runs its timers. */
	async function read(reset) {
		const counts = await within(
			ANSWER_MS,
			"an answer of the main thread",
			page.evaluate(
				(again) =>
					new Promise((resolve) => {
						setTimeout(() => {
							const counted = { ...window.__watch };
							if (again) {
								Object.assign(window.__watch, {
									changes: 0,
									commits: 0,
									gap: 0,
								});
							}
							resolve(counted);
						}, 0);
					}),
				reset
			)
		);
		return counts;
	}

	/** Waits until the page has asked the API nothing for a second. */
	async function settled() {
		const deadline = Date.now() + SETTLE_MS;
		let before = -1;
		while (before !== requests.length) {
			assert.ok(
				Date.now() < deadline,
				`the page keeps asking: ${requests.slice(-20).join(", ")}`
			);
			before = requests.length;
			await page.waitForTimeout(1000);
		}
	}

	return {
		settled,

		/** Requests to the API whose address holds `part`, since the start. */
		asked: (part) => requests.filter((request) => request.includes(part)),

		/**
		 * One step with its limits: the time it may take, and what the page may
		 * do in it. Prints what it really did, so a limit can be judged.
		 */
		async step(what, limits, run) {
			await read(true);
			const before = requests.length;
			const result = await within(limits.ms ?? STEP_MS, what, run());
			const counts = await read(false);
			const used = {
				changes: counts.changes,
				commits: counts.commits,
				gap: Math.round(counts.gap),
				requests: requests.length - before,
			};
			console.log(`watch: ${what}: ${JSON.stringify(used)}`);
			if (used.requests > limits.requests) {
				console.log(`watch: asked: ${requests.slice(before).join(", ")}`);
			}
			for (const [name, most] of Object.entries(limits)) {
				if (name !== "ms") {
					assert.ok(
						used[name] <= most,
						`FROZEN: ${what}: ${used[name]} ${name}, at most ${most}`
					);
				}
			}
			return result;
		},
	};
}
