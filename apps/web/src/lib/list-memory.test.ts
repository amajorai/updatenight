import { describe, expect, it } from "bun:test";
import {
	type ArrivalSignals,
	cameBack,
	listMemoryKey,
	pagesToRestore,
	parseListMemory,
	parseRowCard,
} from "./list-memory";

const HREF = "https://updatenight.com/publishers/techcrunch";

function signals(over: Partial<ArrivalSignals> = {}): ArrivalSignals {
	return {
		href: HREF,
		initialHref: "https://updatenight.com/news",
		lastTraversal: null,
		loadType: "navigate",
		loadUsed: false,
		now: 1_000_000,
		...over,
	};
}

describe("the address a list remembers itself under", () => {
	it("keeps the path and the query, not the hash", () => {
		expect(
			listMemoryKey({ pathname: "/news", search: "?category=release" })
		).toBe("un:list:/news?category=release");
		expect(listMemoryKey({ pathname: "/publishers/vercel", search: "" })).toBe(
			"un:list:/publishers/vercel"
		);
	});
});

describe("reading a remembered place", () => {
	it("reads pages and scroll", () => {
		expect(parseListMemory('{"pages":3,"top":5120}')).toEqual({
			pages: 3,
			top: 5120,
		});
	});

	it.each([
		null,
		"",
		"not json",
		"null",
		"[]",
		'{"pages":0,"top":0}',
		'{"pages":2.5,"top":0}',
		'{"pages":2,"top":-1}',
		'{"pages":"2","top":0}',
		'{"pages":2}',
	])("answers null for %p", (raw) => {
		expect(parseListMemory(raw)).toBeNull();
	});
});

describe("the pages to load again", () => {
	it("loads the pages after the one the server sent, up to the remembered one", () => {
		expect(pagesToRestore({ pages: 4, top: 0 }, 1, 6)).toEqual([2, 3, 4]);
		expect(pagesToRestore({ pages: 4, top: 0 }, 2, 6)).toEqual([3, 4]);
	});

	it("never asks past the last page, as stories can be taken down", () => {
		expect(pagesToRestore({ pages: 9, top: 0 }, 1, 3)).toEqual([2, 3]);
	});

	it("loads nothing without a memory or with only the first page", () => {
		expect(pagesToRestore(null, 1, 6)).toEqual([]);
		expect(pagesToRestore({ pages: 1, top: 800 }, 1, 6)).toEqual([]);
	});
});

describe("whether the reader came back", () => {
	it("is true for Back or Forward to this address inside the site", () => {
		expect(
			cameBack(signals({ lastTraversal: { at: 999_000, href: HREF } }))
		).toBe(true);
	});

	it("is false for a link to the page, even after Back elsewhere", () => {
		expect(cameBack(signals())).toBe(false);
		expect(
			cameBack(
				signals({
					lastTraversal: { at: 999_000, href: "https://updatenight.com/news" },
				})
			)
		).toBe(false);
	});

	it("forgets a Back from long ago", () => {
		expect(
			cameBack(
				signals({ lastTraversal: { at: 1_000_000 - 61_000, href: HREF } })
			)
		).toBe(false);
	});

	it("is true once for a reload or a Back into a reloaded document", () => {
		for (const loadType of ["reload", "back_forward"]) {
			expect(cameBack(signals({ initialHref: HREF, loadType }))).toBe(true);
			expect(
				cameBack(signals({ initialHref: HREF, loadType, loadUsed: true }))
			).toBe(false);
		}
	});

	it("is false for a page first opened in this document", () => {
		expect(cameBack(signals({ initialHref: HREF, loadType: "navigate" }))).toBe(
			false
		);
		expect(cameBack(signals({ loadType: "reload" }))).toBe(false);
	});
});

describe("the card a sideways row opens at", () => {
	it("is the stored one", () => {
		expect(parseRowCard("26")).toBe(26);
		expect(parseRowCard("4.25")).toBe(4.25);
	});

	it("is the first one without a usable number", () => {
		for (const raw of [null, "", "0", "-3", "Infinity", "card"]) {
			expect(parseRowCard(raw)).toBe(0);
		}
	});
});
