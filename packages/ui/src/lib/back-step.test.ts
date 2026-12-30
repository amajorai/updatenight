import { describe, expect, test } from "bun:test";
import {
	BACK_STEP_KEY,
	type BackStepHost,
	createBackSteps,
	isPageChangeClick,
	NAVIGATION_WAIT_MS,
	SCROLL_WAIT_MS,
	sheetIds,
} from "./back-step";

interface Entry {
	scroll: ScrollRestoration;
	state: unknown;
	url: string;
}

type Listener = (event: Event) => void;

/**
 * A browser tab's history, enough for the back steps: entries, Back and
 * Forward as tasks that fire popstate (capture listeners first, like the
 * window's), timers, and a router that counts the popstates it hears.
 */
function fakeTab(start = "https://un.test/directory") {
	const entries: Entry[] = [
		{ scroll: "auto", state: { page: "home" }, url: "https://un.test/" },
		{ scroll: "auto", state: { page: "directory" }, url: start },
	];
	let index = 1;
	const tasks: (() => void)[] = [];
	const timers: { at: number; fn: () => void }[] = [];
	let clock = 0;
	const capture: Listener[] = [];
	const bubble: Listener[] = [];
	const clicks: Listener[] = [];
	const routerHeard: string[] = [];

	const fire = () => {
		let stopped = false;
		const event = {
			stopImmediatePropagation: () => {
				stopped = true;
			},
		} as unknown as Event;
		for (const fn of [...capture, ...bubble]) {
			if (stopped) {
				return;
			}
			fn(event);
		}
	};
	const go = (delta: number) => {
		tasks.push(() => {
			const next = index + delta;
			if (next < 0 || next >= entries.length) {
				return;
			}
			index = next;
			fire();
		});
	};
	const host: BackStepHost = {
		addEventListener: (_type, fn, useCapture) => {
			(useCapture ? capture : bubble).push(fn);
		},
		document: {
			addEventListener: (_type, fn) => {
				clicks.push(fn);
			},
		},
		history: {
			back: () => go(-1),
			pushState: (data, _unused, url) => {
				entries.splice(index + 1);
				entries.push({
					// A new entry starts with the choice of the one before it.
					scroll: entries[index]?.scroll ?? "auto",
					state: data,
					url: new URL(String(url ?? entries[index]?.url), entries[index]?.url)
						.href,
				});
				index += 1;
			},
			replaceState: (data, _unused, url) => {
				const here = entries[index] as Entry;
				entries[index] = {
					scroll: here.scroll,
					state: data,
					url: new URL(String(url ?? here.url), here.url).href,
				};
			},
			get scrollRestoration() {
				return entries[index]?.scroll ?? "auto";
			},
			set scrollRestoration(scroll) {
				(entries[index] as Entry).scroll = scroll;
			},
			get state() {
				return entries[index]?.state ?? null;
			},
		},
		location: {
			get href() {
				return entries[index]?.url ?? "";
			},
		},
		setTimeout: (fn, ms) => {
			timers.push({ at: clock + ms, fn });
		},
	};
	// The app router listens after the back steps are installed.
	const listenAsRouter = () =>
		bubble.push(() => routerHeard.push(host.location.href));

	/** Runs queued Back/Forward tasks and timers due within `ms`. */
	const wait = (ms = 0) => {
		clock += ms;
		for (let round = 0; round < 20; round += 1) {
			const task = tasks.shift();
			if (task) {
				task();
				continue;
			}
			const due = timers.findIndex((timer) => timer.at <= clock);
			if (due === -1) {
				return;
			}
			const [timer] = timers.splice(due, 1);
			timer?.fn();
		}
	};
	const click = (href: string) => {
		const link = {
			getAttribute: () => href,
			hasAttribute: () => false,
			href: new URL(href, host.location.href).href,
		};
		const event = {
			button: 0,
			target: { closest: () => link },
		} as unknown as Event;
		for (const fn of clicks) {
			fn(event);
		}
	};
	return {
		back: () => {
			host.history.back();
			wait();
		},
		click,
		entries,
		forward: () => {
			go(1);
			wait();
		},
		host,
		index: () => index,
		listenAsRouter,
		routerHeard,
		wait,
	};
}

/** A sheet whose open state runs the hook's effects, as React would. */
function sheet(
	steps: ReturnType<typeof createBackSteps>,
	id: string
): { close: () => void; open: () => void; readonly isOpen: boolean } {
	let open = false;
	const setOpen = (next: boolean) => {
		if (next === open) {
			return;
		}
		open = next;
		if (next) {
			steps.opened(id);
		} else {
			steps.closed(id);
		}
	};
	steps.attach(id, { isOpen: () => open, setOpen });
	return {
		close: () => setOpen(false),
		get isOpen() {
			return open;
		},
		open: () => setOpen(true),
	};
}

function setup(start?: string) {
	const tab = fakeTab(start);
	const steps = createBackSteps(tab.host);
	tab.listenAsRouter();
	return { steps, tab };
}

describe("phone sheet back steps", () => {
	test("opening adds one entry for the same address; Back closes the sheet", () => {
		const { steps, tab } = setup();
		const drawer = sheet(steps, "category");
		drawer.open();
		expect(tab.entries).toHaveLength(3);
		expect(tab.host.location.href).toBe("https://un.test/directory");
		expect(sheetIds(tab.host.history.state)).toEqual(["category"]);

		tab.back();
		expect(drawer.isOpen).toBe(false);
		expect(tab.host.location.href).toBe("https://un.test/directory");
		tab.wait();
		// The sheet closed by Back takes nothing else off.
		expect(tab.index()).toBe(1);

		tab.back();
		expect(tab.host.location.href).toBe("https://un.test/");
	});

	test("with a #part in the address, Back leaves the page where it is", () => {
		const { steps, tab } = setup("https://un.test/news/1#replies");
		const drawer = sheet(steps, "picture");
		drawer.open();
		tab.back();
		// The browser reads this right after the event.
		expect(tab.host.history.scrollRestoration).toBe("manual");
		tab.wait(SCROLL_WAIT_MS);
		expect(tab.host.history.scrollRestoration).toBe("auto");
	});

	test("a link in a sheet over a #part gives the new page its own scroll", () => {
		const { steps, tab } = setup("https://un.test/news/1#replies");
		const drawer = sheet(steps, "menu");
		drawer.open();
		tab.click("/directory");
		drawer.close();
		tab.host.history.pushState({ page: "directory" }, "", "/directory");
		expect(tab.host.history.scrollRestoration).toBe("auto");
	});

	test("without a #part the browser's own scroll is left alone", () => {
		const { steps, tab } = setup();
		sheet(steps, "category").open();
		expect(tab.entries.map((entry) => entry.scroll)).toEqual([
			"auto",
			"auto",
			"auto",
		]);
	});

	test("Forward opens it again without a new entry", () => {
		const { steps, tab } = setup();
		const drawer = sheet(steps, "category");
		drawer.open();
		tab.back();
		tab.wait();
		tab.forward();
		expect(drawer.isOpen).toBe(true);
		expect(tab.entries).toHaveLength(3);
		expect(tab.index()).toBe(2);
		tab.back();
		expect(drawer.isOpen).toBe(false);
	});

	test("closing another way takes the entry off, quietly", () => {
		const { steps, tab } = setup();
		const drawer = sheet(steps, "category");
		drawer.open();
		drawer.close();
		tab.wait();
		expect(tab.index()).toBe(1);
		// The router did not hear the step come off.
		expect(tab.routerHeard).toEqual([]);
		tab.back();
		expect(tab.host.location.href).toBe("https://un.test/");
	});

	test("a link in the sheet takes the sheet's entry, so Back skips it", () => {
		const { steps, tab } = setup();
		const drawer = sheet(steps, "category");
		drawer.open();
		tab.click("/directory?category=ai-agents");
		drawer.close();
		tab.wait();
		// The router pushes the new page a moment later.
		tab.host.history.pushState(
			{ page: "ai" },
			"",
			"/directory?category=ai-agents"
		);
		expect(tab.entries.map((entry) => entry.url)).toEqual([
			"https://un.test/",
			"https://un.test/directory",
			"https://un.test/directory?category=ai-agents",
		]);
		tab.wait(NAVIGATION_WAIT_MS);
		expect(tab.index()).toBe(2);
		tab.back();
		expect(tab.host.location.href).toBe("https://un.test/directory");
		expect(drawer.isOpen).toBe(false);
	});

	test("opened again soon after, a link in it still takes its entry", () => {
		const { steps, tab } = setup();
		const drawer = sheet(steps, "more");
		drawer.open();
		tab.click("/news");
		drawer.close();
		tab.host.history.pushState({ page: "news" }, "", "/news");
		tab.wait(NAVIGATION_WAIT_MS / 2);
		drawer.open();
		// The wait for the first link runs out while the sheet is open.
		tab.wait(NAVIGATION_WAIT_MS / 2);
		expect(drawer.isOpen).toBe(true);
		tab.click("/tools");
		drawer.close();
		tab.host.history.pushState({ page: "tools" }, "", "/tools");
		tab.back();
		expect(tab.host.location.href).toBe("https://un.test/news");
		expect(drawer.isOpen).toBe(false);
	});

	test("a link to the page already shown takes the entry off", () => {
		const { steps, tab } = setup();
		const drawer = sheet(steps, "category");
		drawer.open();
		tab.click("/directory");
		drawer.close();
		tab.wait();
		expect(tab.index()).toBe(1);
	});

	test("a row handing over to a dialog keeps one entry", () => {
		const { steps, tab } = setup();
		const menu = sheet(steps, "menu");
		const dialog = sheet(steps, "dialog");
		menu.open();
		menu.close();
		dialog.open();
		tab.wait();
		expect(tab.entries).toHaveLength(3);
		expect(sheetIds(tab.host.history.state)).toEqual(["dialog"]);
		tab.back();
		expect(dialog.isOpen).toBe(false);
		tab.wait();
		tab.back();
		expect(tab.host.location.href).toBe("https://un.test/");
	});

	test("a sheet on a sheet: Back closes the top one only", () => {
		const { steps, tab } = setup();
		const agent = sheet(steps, "agent");
		const settings = sheet(steps, "settings");
		agent.open();
		settings.open();
		expect(sheetIds(tab.host.history.state)).toEqual(["agent", "settings"]);
		tab.back();
		expect(settings.isOpen).toBe(false);
		expect(agent.isOpen).toBe(true);
		tab.forward();
		expect(settings.isOpen).toBe(true);
		expect(agent.isOpen).toBe(true);
		tab.back();
		tab.back();
		expect(agent.isOpen).toBe(false);
		expect(tab.index()).toBe(1);
	});

	test("the router saving its state keeps the entry marked", () => {
		const { steps, tab } = setup();
		const drawer = sheet(steps, "category");
		drawer.open();
		tab.host.history.replaceState({ page: "directory", tree: 2 }, "");
		const state = tab.host.history.state as Record<string, unknown>;
		expect(state[BACK_STEP_KEY]).toEqual(["category"]);
		expect(state.tree).toBe(2);
	});

	test("an effect run again while open does not go back", () => {
		const { steps, tab } = setup();
		let open = true;
		steps.attach("category", { isOpen: () => open, setOpen: () => undefined });
		steps.opened("category");
		steps.closed("category");
		steps.opened("category");
		tab.wait();
		expect(tab.entries).toHaveLength(3);
		expect(tab.index()).toBe(2);
		open = false;
		steps.closed("category");
		tab.wait();
		expect(tab.index()).toBe(1);
	});
});

describe("isPageChangeClick", () => {
	const here = "https://un.test/directory";
	const click = (
		link: { href: string; target?: string; download?: boolean } | null,
		extra: Record<string, unknown> = {}
	) =>
		({
			button: 0,
			...extra,
			target: {
				closest: () =>
					link && {
						getAttribute: () => link.href,
						hasAttribute: (name: string) =>
							name === "download" && Boolean(link.download),
						href: new URL(link.href, here).href,
						target: link.target,
					},
			},
		}) as unknown as Event;

	test("a link to another page of the site", () => {
		expect(isPageChangeClick(click({ href: "/directory?x=1" }), here)).toBe(
			true
		);
	});

	test("not the page already shown, another site, a new tab or a download", () => {
		expect(isPageChangeClick(click({ href: "/directory" }), here)).toBe(false);
		expect(isPageChangeClick(click({ href: "https://x.test/" }), here)).toBe(
			false
		);
		expect(
			isPageChangeClick(click({ href: "/news", target: "_blank" }), here)
		).toBe(false);
		expect(
			isPageChangeClick(click({ download: true, href: "/kit.zip" }), here)
		).toBe(false);
		expect(
			isPageChangeClick(click({ href: "/news" }, { metaKey: true }), here)
		).toBe(false);
		expect(isPageChangeClick(click(null), here)).toBe(false);
	});
});
