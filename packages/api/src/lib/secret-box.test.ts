import { describe, expect, it } from "bun:test";
import {
	maskSecret,
	openSecret,
	SecretBoxError,
	sealSecret,
} from "./secret-box.ts";

const KEY = "k".repeat(40);
const OTHER_KEY = "o".repeat(40);

describe("secret box", () => {
	it("seals a secret that opens again with the same key", () => {
		const sealed = sealSecret("treg_live_abcdef123456", KEY);
		expect(sealed.startsWith("v1:")).toBe(true);
		expect(sealed).not.toContain("treg_live_abcdef123456");
		expect(openSecret(sealed, KEY)).toBe("treg_live_abcdef123456");
	});

	it("seals the same secret differently each time", () => {
		expect(sealSecret("same", KEY)).not.toBe(sealSecret("same", KEY));
	});

	it("does not open with another key or another purpose", () => {
		const sealed = sealSecret("secret value", KEY);
		expect(() => openSecret(sealed, OTHER_KEY)).toThrow(SecretBoxError);
		expect(() => openSecret(sealed, KEY, "other")).toThrow(SecretBoxError);
	});

	it("refuses a changed or unknown value", () => {
		const sealed = sealSecret("secret value", KEY);
		const parts = sealed.split(":");
		const body = parts[3] ?? "";
		const flipped = `${body.slice(0, -1)}${body.endsWith("A") ? "B" : "A"}`;
		const changed = [parts[0], parts[1], parts[2], flipped].join(":");
		expect(() => openSecret(changed, KEY)).toThrow(SecretBoxError);
		expect(() => openSecret("plain text", KEY)).toThrow(SecretBoxError);
		expect(() => openSecret("v2:a:b:c", KEY)).toThrow(SecretBoxError);
	});

	it("refuses a short key", () => {
		expect(() => sealSecret("x", "short")).toThrow(SecretBoxError);
	});

	it("masks all but the last 4 characters of a long secret", () => {
		expect(maskSecret("treg_live_abcdef123456")).toBe("••••3456");
		expect(maskSecret("12345678")).toBe("••••");
		expect(maskSecret("")).toBe("••••");
	});
});
