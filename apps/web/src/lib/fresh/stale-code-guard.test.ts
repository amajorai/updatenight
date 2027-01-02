import { beforeEach, describe, expect, test } from "bun:test";

import type { StyleLink } from "./mend-styles";
import {
	type GuardEvent,
	type GuardNavigation,
	type GuardWindow,
	staleCodeGuardScript,
} from "./stale-code-guard";
import { memoryMarks } from "./test-marks";

// The guard as the page runs it: the text of the inline script, run against
// a window stood in for. Each "page load" runs the script again with the
// same sessionStorage, as a reload does.

const ORIGIN = "https://app.updatenight.com";

let marks: ReturnType<typeof memoryMarks>;
let reloads: number;
let timers: { ms: number; run: () => void }[];
/** The style files of the page, in their order. */
let links: (StyleLink & { tagName: string })[];

/** The wait of a failure ends, the longer one of a page left does not. */
function afterTheWait() {
	const due = timers.filter(({ ms }) => ms < 10_000);
	timers = timers.filter(({ ms }) => ms >= 10_000);
	for (const { run } of due) {
		run();
	}
}

/**
 * One load of the page: runs the inline script, answers its listeners.
 * An old browser has no Navigation API.
 */
function loadPage(build = "b1", old = false) {
	const listeners = new Map<string, (event: GuardEvent) => void>();
	let navigate: ((event: GuardNavigation) => void) | undefined;
	const win: GuardWindow = {
		addEventListener: (type, listener) => {
			listeners.set(type, listener);
		},
		document: { querySelectorAll: () => links },
		location: {
			origin: ORIGIN,
			reload: () => {
				reloads += 1;
			},
		},
		navigation: old
			? undefined
			: {
					addEventListener: (_type, listener) => {
						navigate = listener;
					},
				},
		sessionStorage: marks,
		setTimeout: (run, ms) => timers.push({ ms, run }),
	};
	new Function("window", staleCodeGuardScript(build))(win);
	return {
		error: (event: GuardEvent) => listeners.get("error")?.(event),
		isLeaving: () => win.unLeaving?.(),
		leave: () => listeners.get("beforeunload")?.({}),
		navigate: (event: GuardNavigation) => navigate?.(event),
		rejection: (reason: unknown) =>
			listeners.get("unhandledrejection")?.({ reason }),
		show: (persisted: boolean) => listeners.get("pageshow")?.({ persisted }),
	};
}

/** A style file in the page, lost unless it has rules. */
function styleLink(href: string, rules = 0, rel = "stylesheet") {
	const link: (typeof links)[number] = {
		after: (next) => {
			links.splice(links.indexOf(link) + 1, 0, next as typeof link);
		},
		cloneNode: () => styleLink(href, 0, rel),
		href,
		rel,
		sheet: rules ? ({ cssRules: { length: rules } } as CSSStyleSheet) : null,
		tagName: "LINK",
	};
	return link;
}

const missingChunk: GuardEvent = {
	target: {
		src: `${ORIGIN}/_next/static/chunks/app/play/page-1a2b.js`,
		tagName: "SCRIPT",
	},
};

beforeEach(() => {
	marks = memoryMarks();
	reloads = 0;
	timers = [];
	links = [];
});

describe("the stale-code guard", () => {
	test("says whether the reader is on the way out", () => {
		const page = loadPage();
		expect(page.isLeaving()).toBe(false);
		page.leave();
		expect(page.isLeaving()).toBe(true);
		page.show(true);
		expect(page.isLeaving()).toBe(false);
	});

	test("a chunk that fails to load reloads once, then never loops", () => {
		loadPage().error(missingChunk);
		expect(reloads).toBe(1);
		expect(marks.keys()).toEqual(["un-reload:stale-code:b1"]);
		// The reload still misses the chunk: the page stays.
		const second = loadPage();
		second.error(missingChunk);
		second.error(missingChunk);
		expect(reloads).toBe(1);
	});

	test("a later build gets its own one reload", () => {
		loadPage("b1").error(missingChunk);
		loadPage("b2").error(missingChunk);
		loadPage("b2").error(missingChunk);
		expect(reloads).toBe(2);
	});

	test("a CSS chunk, a ChunkLoadError and a failed dynamic import", () => {
		loadPage("css").error({
			target: { href: `${ORIGIN}/_next/static/css/3c4d.css`, tagName: "LINK" },
		});
		const chunkError = new Error("Loading chunk 4821 failed.");
		chunkError.name = "ChunkLoadError";
		loadPage("chunk").rejection(chunkError);
		loadPage("import").rejection(
			new TypeError(
				`Failed to fetch dynamically imported module: ${ORIGIN}/_next/static/chunks/a.js`
			)
		);
		loadPage("message").error({
			message: "Uncaught ChunkLoadError: Loading chunk 7 failed",
		});
		expect(reloads).toBe(4);
	});

	test("a page that is being left does not come back", () => {
		const page = loadPage();
		page.leave();
		page.error(missingChunk);
		page.rejection(new Error("Loading chunk 7 failed"));
		expect(reloads).toBe(0);
		expect(marks.keys()).toEqual([]);
	});

	test("an old browser waits, since it may not say that it leaves", () => {
		loadPage("b1", true).error(missingChunk);
		expect(reloads).toBe(0);
		expect(marks.keys()).toEqual([]);
		afterTheWait();
		expect(reloads).toBe(1);
		// Told in the meantime that it leaves: it goes on waiting.
		const page = loadPage("b2", true);
		page.rejection(new Error("Loading chunk 7 failed"));
		page.leave();
		afterTheWait();
		expect(reloads).toBe(1);
	});

	test("a page about to be opened counts as leaving, a step does not", () => {
		const page = loadPage("away");
		page.navigate({ destination: { sameDocument: false } });
		page.error(missingChunk);
		expect(reloads).toBe(0);
		const stays = loadPage("step");
		stays.navigate({ destination: { sameDocument: true } });
		stays.error(missingChunk);
		expect(reloads).toBe(1);
		const saves = loadPage("download");
		saves.navigate({
			destination: { sameDocument: false },
			downloadRequest: "tickets.csv",
		});
		saves.error(missingChunk);
		expect(reloads).toBe(2);
	});

	test("a page that was not left after all reloads once", () => {
		const page = loadPage();
		page.leave();
		page.error(missingChunk);
		for (const { run } of timers) {
			run();
		}
		expect(reloads).toBe(1);
	});

	test("the wait starts again when it is left again", () => {
		const page = loadPage();
		page.leave();
		page.leave();
		page.error(missingChunk);
		timers[0]?.run();
		expect(reloads).toBe(0);
		timers[1]?.run();
		expect(reloads).toBe(1);
	});

	test("a page opened again with Back gets its missing code", () => {
		const page = loadPage();
		page.leave();
		page.error(missingChunk);
		page.show(true);
		expect(reloads).toBe(1);
		// The first wait ends later: nothing is left to do.
		timers[0]?.run();
		expect(reloads).toBe(1);
	});

	test("a page left while it loads is not kept because it is shown", () => {
		const page = loadPage();
		page.leave();
		page.error(missingChunk);
		// Safari: dropping the code ends the load, which shows the page.
		page.show(false);
		page.error(missingChunk);
		expect(reloads).toBe(0);
		// Still there long after: it was not left.
		timers[0]?.run();
		expect(reloads).toBe(1);
	});

	test("a style file that fails is asked for once more, in its place", () => {
		const [first, lost, last] = ["a", "b", "c"].map(
			(name) => `${ORIGIN}/_next/static/chunks/${name}.css`
		) as [string, string, string];
		links = [styleLink(first, 3), styleLink(lost), styleLink(last, 3)];
		const page = loadPage();
		page.error({ target: links[1] });
		const wanted = [first, lost, `${lost}?again=1`, last];
		expect(links.map(({ href }) => href)).toEqual(wanted);
		page.show(false);
		expect(links.map(({ href }) => href)).toEqual(wanted);
		expect(reloads).toBe(0);
		// The second try fails too: the file is gone, so the page loads again.
		page.error({ target: links[2] });
		expect(links).toHaveLength(4);
		expect(reloads).toBe(1);
	});

	test("a style file lost without an error is found when the page shows", () => {
		const lost = `${ORIGIN}/_next/static/chunks/b.css?dpl=9`;
		links = [
			styleLink(`${ORIGIN}/_next/static/chunks/a.css`, 3),
			styleLink(lost),
			styleLink("https://fonts.example/c.css"),
		];
		const page = loadPage();
		page.show(false);
		page.show(true);
		expect(links.map(({ href }) => href)).toEqual([
			`${ORIGIN}/_next/static/chunks/a.css`,
			lost,
			`${lost}&again=1`,
			"https://fonts.example/c.css",
		]);
		expect(reloads).toBe(0);
	});

	test("a preload that fails is not mended: the page loads again", () => {
		links = [styleLink(`${ORIGIN}/_next/static/chunks/a.css`, 0, "preload")];
		loadPage().error({ target: links[0] });
		expect(links).toHaveLength(1);
		expect(reloads).toBe(1);
	});

	test("leaves other failures alone", () => {
		const page = loadPage();
		page.error({
			target: { src: "https://data.amajor.ai/js/script.js", tagName: "SCRIPT" },
		});
		page.error({ target: { src: `${ORIGIN}/assets/a.png`, tagName: "IMG" } });
		page.error({
			error: new TypeError("x is undefined"),
			message: "x is undefined",
		});
		page.rejection(new Error("Failed to fetch"));
		expect(reloads).toBe(0);
	});

	test("storage that cannot be used allows no reload", () => {
		const win = {
			addEventListener: (
				type: string,
				listener: (event: GuardEvent) => void
			) => {
				if (type === "error") {
					listener(missingChunk);
				}
			},
			location: {
				origin: ORIGIN,
				reload: () => {
					reloads += 1;
				},
			},
			get sessionStorage(): never {
				throw new Error("SecurityError");
			},
			setTimeout: (run: () => void) => run(),
		};
		new Function("window", staleCodeGuardScript("b1"))(win);
		expect(reloads).toBe(0);
	});

	test("the build id cannot close the script tag", () => {
		const script = staleCodeGuardScript("</script><script>alert(1)//");
		expect(script).not.toContain("</script>");
	});
});
