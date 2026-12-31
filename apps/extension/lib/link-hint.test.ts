import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { attachLinkHint } from "./link-hint";

// The hint at a link to a listed tool, over a stand-in for the page.

type Listener = (event: { target: unknown }) => void;

const world = globalThis as unknown as { document?: unknown; window?: unknown };
const original = { document: world.document, window: world.window };
let shown: unknown[] = [];

function events() {
	const listeners = new Map<string, Set<Listener>>();
	return {
		addEventListener: (type: string, run: Listener) => {
			listeners.set(type, (listeners.get(type) ?? new Set<Listener>()).add(run));
		},
		removeEventListener: (type: string, run: Listener) => listeners.get(type)?.delete(run),
		fire: (type: string, target: unknown = null) => {
			for (const run of [...(listeners.get(type) ?? [])]) run({ target });
		},
	};
}

function link() {
	const inside = { name: "words of the link" };
	const node = {
		...events(),
		contains: (other: unknown) => other === inside,
		getBoundingClientRect: () => ({ bottom: 20, left: 10, width: 50 }),
		inside,
		isConnected: true,
	};
	attachLinkHint(node as unknown as HTMLAnchorElement, { name: "Pixel", tagline: "Pixel art" });
	return node;
}

let page: ReturnType<typeof events>;

beforeEach(() => {
	shown = [];
	page = events();
	world.window = { innerWidth: 800, matchMedia: () => ({ matches: false }) };
	world.document = {
		...page,
		body: { appendChild: (node: unknown) => shown.push(node) },
		createElement: () => {
			const node = {
				offsetWidth: 100,
				remove: () => {
					shown = shown.filter((other) => other !== node);
				},
				style: {},
			};
			return node;
		},
	};
});

afterAll(() => {
	Object.assign(world, original);
});

describe("the hint at a link", () => {
	it("shows while the pointer is on the link", () => {
		const node = link();
		node.fire("mouseenter");
		page.fire("mouseover", node.inside);
		expect(shown).toHaveLength(1);
		node.fire("mouseleave");
		expect(shown).toHaveLength(0);
	});

	it("goes when the link is clicked", () => {
		const node = link();
		node.fire("mouseenter");
		node.fire("click");
		expect(shown).toHaveLength(0);
	});

	it("goes when the page takes the link away under the pointer", () => {
		const node = link();
		node.fire("mouseenter");
		node.isConnected = false;
		page.fire("mouseover", { name: "the next page" });
		expect(shown).toHaveLength(0);
	});
});
