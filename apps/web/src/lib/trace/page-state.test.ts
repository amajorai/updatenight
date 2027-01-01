import { beforeEach, describe, expect, spyOn, test } from "bun:test";

import {
	isUnfinishedPart,
	pageState,
	resetPageEnd,
	watchPageEnd,
} from "./page-state";

/** A page that holds only comments, as React marks its parts. */
function fakePage(comments: string[], readyState: DocumentReadyState) {
	const listeners = new Set<() => void>();
	const now = { comments, readyState };
	const page = {
		addEventListener: (_type: string, listener: () => void) =>
			listeners.add(listener),
		createTreeWalker: () => {
			let at = -1;
			return {
				get currentNode() {
					return { nodeValue: now.comments[at] };
				},
				nextNode: () => {
					at += 1;
					return at < now.comments.length;
				},
			};
		},
		get readyState() {
			return now.readyState;
		},
		removeEventListener: (_type: string, listener: () => void) =>
			listeners.delete(listener),
	};
	return {
		asDocument: page as unknown as Document,
		change(next: DocumentReadyState, left: string[]) {
			now.readyState = next;
			now.comments = left;
			for (const listener of [...listeners]) {
				listener();
			}
		},
		listeners,
	};
}

beforeEach(resetPageEnd);

describe("isUnfinishedPart", () => {
	test("is only React's #419", () => {
		expect(
			isUnfinishedPart(
				"Minified React error #419; visit https://react.dev/errors/419 for the full message"
			)
		).toBe(true);
		expect(isUnfinishedPart("Minified React error #418; visit")).toBe(false);
		expect(isUnfinishedPart("Minified React error #4190; visit")).toBe(false);
	});
});

describe("pageState", () => {
	test("says a part is still waiting while its mark is in the page", () => {
		const { asDocument } = fakePage(["$", "/$", "$?", "/$"], "loading");
		expect(pageState(asDocument)).toMatchObject({
			partWaiting: true,
			partWaitingAtEnd: null,
			readyState: "loading",
		});
	});

	test("finished, failed and revealing parts are not waiting", () => {
		const { asDocument } = fakePage(["$", "$!", "$~", "/$"], "complete");
		expect(pageState(asDocument)?.partWaiting).toBe(false);
	});

	test("says how much of the page came, once its answer ended", () => {
		const { asDocument } = fakePage(["$?"], "interactive");
		const entries = spyOn(performance, "getEntriesByType");
		const answer = (responseEnd: number) =>
			entries.mockReturnValue([
				{ decodedBodySize: 65_536, responseEnd },
			] as unknown as PerformanceEntryList);
		try {
			answer(0);
			expect(pageState(asDocument)).toMatchObject({
				loaded: false,
				receivedBytes: null,
			});
			answer(840);
			expect(pageState(asDocument)).toMatchObject({
				loaded: true,
				receivedBytes: 65_536,
			});
		} finally {
			entries.mockRestore();
		}
	});

	test("there is none without a page", () => {
		expect(pageState(undefined)).toBeNull();
	});
});

describe("watchPageEnd", () => {
	test("remembers a part that never came, after React took its mark out", () => {
		const page = fakePage(["$?"], "loading");
		watchPageEnd(page.asDocument);
		page.change("interactive", ["$?"]);
		page.change("complete", []);
		expect(pageState(page.asDocument)).toMatchObject({
			partWaiting: false,
			partWaitingAtEnd: true,
			readyState: "complete",
		});
		expect(page.listeners.size).toBe(0);
	});

	test("a page that ended whole has no part waiting", () => {
		const page = fakePage(["$?"], "loading");
		watchPageEnd(page.asDocument);
		page.change("interactive", ["$"]);
		expect(pageState(page.asDocument)?.partWaitingAtEnd).toBe(false);
	});

	test("looks at once when the page has already ended", () => {
		const page = fakePage(["$?"], "interactive");
		watchPageEnd(page.asDocument);
		expect(pageState(page.asDocument)?.partWaitingAtEnd).toBe(true);
		expect(page.listeners.size).toBe(0);
	});

	test("stops watching when told to", () => {
		const page = fakePage(["$?"], "loading");
		watchPageEnd(page.asDocument)();
		expect(page.listeners.size).toBe(0);
	});
});
