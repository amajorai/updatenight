import { expect, test } from "bun:test";
import { fetchPreview, publicAddress } from "./preview";

test("preview destinations exclude private, mapped, reserved and documentation addresses", () => {
	for (const address of [
		"127.0.0.1",
		"10.0.0.1",
		"169.254.169.254",
		"100.64.0.1",
		"::1",
		"::ffff:127.0.0.1",
		"fc00::1",
		"2001:db8::1",
		"2002:7f00:1::",
	]) {
		expect(publicAddress(address)).toBe(false);
	}
	for (const address of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) {
		expect(publicAddress(address)).toBe(true);
	}
});
test("private and nonweb preview URLs fail before any request", async () => {
	for (const url of [
		"http://127.0.0.1/x",
		"http://[::1]/",
		"file:///etc/passwd",
		"https://user:pass@example.com",
	]) {
		await expect(fetchPreview(url)).rejects.toThrow();
	}
});

import { previewMetadata } from "./preview";

test("optional preview metadata is bounded and relative images resolve without accepting executable schemes", () => {
	const metadata = previewMetadata("https://example.com/page", {
		ogTitle: "x".repeat(400),
		ogDescription: "y".repeat(3000),
		ogImage: "/social.png",
	});
	expect(metadata.ogTitle).toHaveLength(300);
	expect(metadata.ogDescription).toHaveLength(2000);
	expect(metadata.ogImage).toBe("https://example.com/social.png");
	expect(
		previewMetadata("https://example.com", { ogImage: "javascript:alert(1)" })
			.ogImage
	).toBeNull();
});
