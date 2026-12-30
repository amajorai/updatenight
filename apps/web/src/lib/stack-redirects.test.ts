import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import {
	STACK_REDIRECTS,
	STACKS_GUIDE_PATH,
	YOUR_STACK_PATH,
} from "./stack-redirects";

const destinationOf = (source: string) =>
	STACK_REDIRECTS.find((redirect) => redirect.source === source)?.destination;

describe("STACK_REDIRECTS", () => {
	test("old stack addresses go to Your stack", () => {
		expect(YOUR_STACK_PATH).toBe("/stacks/yours");
		for (const source of ["/cart", "/stack", "/my-stack"]) {
			expect(destinationOf(source)).toBe(YOUR_STACK_PATH);
		}
	});

	test("the old guide goes to the stacks guide", () => {
		expect(destinationOf("/docs/user-guide/cart")).toBe(STACKS_GUIDE_PATH);
		expect(STACKS_GUIDE_PATH).toBe("/docs/user-guide/stacks");
	});

	test("every redirect is permanent and lands on a different path", () => {
		for (const redirect of STACK_REDIRECTS) {
			expect(redirect.permanent).toBe(true);
			expect(redirect.destination).not.toBe(redirect.source);
			expect(redirect.source.startsWith("/")).toBe(true);
		}
	});

	test("shared stack links are left alone", () => {
		for (const redirect of STACK_REDIRECTS) {
			expect(redirect.source.startsWith("/stacks")).toBe(false);
		}
	});

	test("no source is listed twice", () => {
		const sources = STACK_REDIRECTS.map((redirect) => redirect.source);
		expect(new Set(sources).size).toBe(sources.length);
	});
});

// One route per page: a redirected address has no page of its own left over.
const APP = path.join(import.meta.dir, "../../app");

describe("stack routes", () => {
	test("Your stack and All stacks are pages", () => {
		expect(existsSync(path.join(APP, "stacks/yours/page.tsx"))).toBe(true);
		expect(existsSync(path.join(APP, "stacks/(list)/page.tsx"))).toBe(true);
		expect(existsSync(path.join(APP, "stacks/[id]/page.tsx"))).toBe(true);
	});

	test("no redirected address keeps a page", () => {
		for (const redirect of STACK_REDIRECTS) {
			if (redirect.source.startsWith("/docs/")) {
				continue;
			}
			const route = path.join(APP, redirect.source.slice(1));
			expect(existsSync(path.join(route, "page.tsx"))).toBe(false);
			expect(existsSync(path.join(route, "route.ts"))).toBe(false);
		}
	});

	test("the old guide file is gone and the new one is there", () => {
		const guides = path.join(import.meta.dir, "../../content/docs/user-guide");
		expect(existsSync(path.join(guides, "cart.mdx"))).toBe(false);
		expect(existsSync(path.join(guides, "stacks.mdx"))).toBe(true);
	});
});
