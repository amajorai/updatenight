import { expect, test } from "bun:test";
import { hasFailed } from "./use-early-failure";

const src = "https://photos.example/one.png";

test("a picture that broke before the page woke up has failed", () => {
	expect(hasFailed({ complete: true, currentSrc: src, naturalWidth: 0 })).toBe(
		true
	);
});

test("one that loaded, is on its way or has not begun has not", () => {
	for (const img of [
		{ complete: true, currentSrc: src, naturalWidth: 640 },
		{ complete: false, currentSrc: src, naturalWidth: 0 },
		{ complete: true, currentSrc: "", naturalWidth: 0 },
	]) {
		expect(hasFailed(img)).toBe(false);
	}
});
