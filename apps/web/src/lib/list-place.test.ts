import { describe, expect, test } from "bun:test";
import type { ListMemory } from "./list-memory";
import { followListPlace, PLACE_WAIT_MS } from "./list-place";

/** A page `height` tall at most scrolled, with frames run by hand. */
function fakePage(height: number) {
	const saved: ListMemory[] = [];
	let frame: (() => void) | null = null;
	let events: { act: () => void; scroll: () => void } | null = null;
	const state = { gone: false, height, now: 0, top: 0 };
	return {
		listening: () => events !== null,
		page: {
			nextFrame: (run: () => void) => {
				frame = run;
				return () => {
					frame = null;
				};
			},
			now: () => state.now,
			onReader: (next: { act: () => void; scroll: () => void }) => {
				events = next;
				return () => {
					events = null;
				};
			},
			remember: (memory: ListMemory) => {
				saved.push(memory);
			},
			scrollTo: (top: number) => {
				state.top = Math.min(top, state.height);
				events?.scroll();
			},
			top: () => (state.gone ? null : state.top),
		},
		press: () => events?.act(),
		saved,
		scroll: (top: number) => {
			state.top = top;
			events?.scroll();
		},
		state,
		tick: () => {
			const run = frame;
			frame = null;
			run?.();
			return run !== null;
		},
	};
}

describe("followListPlace", () => {
	test("a list opened fresh starts at the top and forgets the old place", () => {
		const fake = fakePage(5000);
		followListPlace(fake.page, null);
		expect(fake.state.top).toBe(0);
		expect(fake.saved).toEqual([{ pages: 1, top: 0 }]);
	});

	test("saves where the reader scrolls, once per frame", () => {
		const fake = fakePage(5000);
		followListPlace(fake.page, null);
		fake.scroll(300);
		fake.scroll(900);
		fake.tick();
		expect(fake.saved.at(-1)).toEqual({ pages: 1, top: 900 });
		expect(fake.saved).toHaveLength(2);
	});

	test("comes back at once when the list is tall enough", () => {
		const fake = fakePage(5000);
		followListPlace(fake.page, { pages: 1, top: 1200 });
		expect(fake.state.top).toBe(1200);
		expect(fake.tick()).toBe(false);
	});

	test("waits for a list that grows when its saved view comes in", () => {
		const fake = fakePage(100);
		followListPlace(fake.page, { pages: 1, top: 1200 });
		expect(fake.state.top).toBe(100);
		fake.tick();
		fake.state.height = 5000;
		fake.tick();
		expect(fake.state.top).toBe(1200);
		expect(fake.tick()).toBe(false);
		expect(fake.saved).toEqual([]);
	});

	test("never pulls a reader who already moved on", () => {
		const fake = fakePage(100);
		followListPlace(fake.page, { pages: 1, top: 1200 });
		fake.press();
		fake.state.height = 5000;
		fake.tick();
		expect(fake.state.top).toBe(100);
		fake.scroll(40);
		fake.tick();
		expect(fake.saved).toEqual([{ pages: 1, top: 40 }]);
	});

	test("gives up on a list that stays shorter than before", () => {
		const fake = fakePage(100);
		followListPlace(fake.page, { pages: 1, top: 1200 });
		fake.state.now = PLACE_WAIT_MS;
		fake.tick();
		expect(fake.tick()).toBe(false);
	});

	test("saves nothing once the list is gone, and stops listening", () => {
		const fake = fakePage(5000);
		const stop = followListPlace(fake.page, null);
		fake.scroll(700);
		fake.state.gone = true;
		fake.tick();
		expect(fake.saved).toEqual([{ pages: 1, top: 0 }]);
		stop();
		expect(fake.listening()).toBe(false);
	});
});
