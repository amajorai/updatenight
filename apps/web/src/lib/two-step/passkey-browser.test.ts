import { expect, test } from "bun:test";
import { deviceName, twoStepErrorText } from "./passkey-browser.ts";

test("a new passkey is named after the device", () => {
	expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64) Chrome/140")).toBe(
		"Windows PC"
	);
	// Android says Linux as well: the phone wins.
	expect(deviceName("Mozilla/5.0 (Linux; Android 16; Pixel 10)")).toBe(
		"Android phone"
	);
	expect(deviceName("something else")).toBe("Passkey");
});

test("a closed passkey window and a lost connection get plain words", () => {
	const closed = Object.assign(new Error("The operation either timed out"), {
		name: "NotAllowedError",
	});
	expect(twoStepErrorText(closed)).toContain("window was closed");
	expect(twoStepErrorText(new TypeError("Failed to fetch"))).toContain(
		"could not be reached"
	);
	expect(twoStepErrorText(new Error("That code is not right"))).toBe(
		"That code is not right"
	);
});
