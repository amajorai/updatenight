import { afterEach, describe, expect, test } from "bun:test";
import { env, getEnvVar } from "better-auth";

// A browser has no process, and some (automated ones, most likely) have a Deno
// object without env. The sign-in library read Deno.env while the page loaded,
// threw and took every page down (issue #292). It is patched in
// patches/better-auth-core@1.7.16.patch: this fails when an update of the
// library drops the patch.

const realProcess = Object.getOwnPropertyDescriptor(globalThis, "process");
const realDeno = Object.getOwnPropertyDescriptor(globalThis, "Deno");

/** Reads both ways the library does, in a browser with this Deno object. */
function readInBrowser(deno: unknown) {
	Object.defineProperty(globalThis, "process", {
		configurable: true,
		value: undefined,
		writable: true,
	});
	Object.defineProperty(globalThis, "Deno", {
		configurable: true,
		value: deno,
		writable: true,
	});
	try {
		return [env.STRAY_DENO, getEnvVar("STRAY_DENO", "fallback")];
	} finally {
		restore();
	}
}

function restore() {
	for (const [name, real] of [
		["process", realProcess],
		["Deno", realDeno],
	] as const) {
		if (real) {
			Object.defineProperty(globalThis, name, real);
		} else {
			Reflect.deleteProperty(globalThis, name);
		}
	}
}

afterEach(restore);

describe("the sign-in library in a browser with a Deno object", () => {
	test("a Deno without env is ignored", () => {
		expect(readInBrowser({})).toEqual([undefined, "fallback"]);
	});

	test("a real Deno still gives its settings", () => {
		const settings: Record<string, string> = { STRAY_DENO: "set" };
		const deno = {
			env: { get: (key: string) => settings[key], toObject: () => settings },
		};
		expect(readInBrowser(deno)).toEqual(["set", "set"]);
	});
});
