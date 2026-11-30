import { afterEach, describe, expect, it } from "bun:test";
import {
	getServerShareRef,
	getShareRef,
	setShareRef,
	subscribeShareRef,
} from "./ref.ts";

const CODE = "abcdefgh";
const hadWindow = "window" in globalThis;
const savedWindow: unknown = Reflect.get(globalThis, "window");

function inBrowser() {
	Reflect.set(globalThis, "window", savedWindow ?? {});
}

function onServer() {
	Reflect.deleteProperty(globalThis, "window");
}

afterEach(() => {
	inBrowser();
	setShareRef(null);
	if (hadWindow) {
		Reflect.set(globalThis, "window", savedWindow);
	} else {
		onServer();
	}
});

describe("getShareRef", () => {
	it("has no code until one is set", () => {
		expect(getShareRef()).toBeNull();
	});

	it("returns the signed-in visitor's code once it is set, in stored form", () => {
		inBrowser();
		setShareRef(CODE.toUpperCase());
		expect(getShareRef()).toBe(CODE);
	});

	it("clears on sign-out", () => {
		inBrowser();
		setShareRef(CODE);
		setShareRef(null);
		expect(getShareRef()).toBeNull();
	});

	it("keeps nothing that is not a referral code", () => {
		inBrowser();
		for (const bad of [
			"badge-harbor-mcp",
			"abcdefgh&utm_source=x",
			"abcdefg",
			"javascript:alert(1)",
			"",
		]) {
			setShareRef(CODE);
			setShareRef(bad);
			expect(getShareRef()).toBeNull();
		}
	});

	it("is never set on the server, where the module is shared by all requests", () => {
		onServer();
		setShareRef(CODE);
		expect(getShareRef()).toBeNull();
		expect(getServerShareRef()).toBeNull();
	});
});

describe("subscribeShareRef", () => {
	it("tells listeners about changes only, until they unsubscribe", () => {
		inBrowser();
		let calls = 0;
		const unsubscribe = subscribeShareRef(() => {
			calls += 1;
		});
		setShareRef(CODE);
		setShareRef(CODE);
		expect(calls).toBe(1);
		setShareRef(null);
		expect(calls).toBe(2);
		unsubscribe();
		setShareRef(CODE);
		expect(calls).toBe(2);
	});
});
