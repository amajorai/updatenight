import { describe, expect, test } from "bun:test";
import { offeredMethods, qrPath, recoveryCodesText, setupKey } from "./setup";

describe("the ways to confirm", () => {
	test("the server's order is kept", () => {
		expect(offeredMethods(["app", "recovery"], true)).toEqual([
			"app",
			"recovery",
		]);
	});

	test("a refusal that names none offers them all", () => {
		const all = ["passkey", "app", "recovery"];
		expect(offeredMethods([], true)).toEqual(all as never);
		expect(offeredMethods(undefined, true)).toEqual(all as never);
	});

	test("a browser without passkeys goes on with the next way", () => {
		expect(offeredMethods(["passkey", "recovery"], false)).toEqual([
			"recovery",
		]);
	});
});

describe("what an authenticator app needs", () => {
	test("the key is the secret in groups of four", () => {
		const uri =
			"otpauth://totp/Update%20Night:a%40b.example?secret=ABCDEFGHIJ&issuer=Update+Night";
		expect(setupKey(uri)).toBe("ABCD EFGH IJ");
	});

	test("the QR code draws its dark squares only", () => {
		expect(
			qrPath([
				[true, false],
				[false, true],
			])
		).toBe("M0 0h1v1h-1zM1 1h1v1h-1z");
	});
});

test("the text file has every recovery code on a line of its own", () => {
	const lines = recoveryCodesText(["aaaaa-bbbbb", "ccccc-ddddd"]).split("\n");
	expect(lines).toContain("aaaaa-bbbbb");
	expect(lines).toContain("ccccc-ddddd");
});
