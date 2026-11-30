import { describe, expect, it } from "bun:test";
import {
	publicImageUrl,
	SHARE_ENTRY_KINDS,
	shareCountId,
	shareCountUpdate,
	shareEventInput,
} from "./share-events.ts";

const NOW = new Date("2026-11-29T12:00:00.000Z");

describe("shareCountUpdate", () => {
	it("adds one to the total and the network, and keeps only listing ids", () => {
		const { filter, update } = shareCountUpdate(
			{ targetKind: "tool", targetId: "e1", brandId: "b1" },
			"linkedin",
			NOW
		);
		expect(filter).toEqual({ _id: "tool:e1" });
		expect(update).toEqual({
			$inc: { total: 1, "networks.linkedin": 1 },
			$set: {
				targetKind: "tool",
				targetId: "e1",
				brandId: "b1",
				updatedAt: NOW,
			},
		});
		// No field about the visitor: no user, address, agent or referrer.
		const written = JSON.stringify(update);
		for (const field of [
			"user",
			"ip",
			"agent",
			"referer",
			"email",
			"identity",
		]) {
			expect(written.toLowerCase()).not.toContain(field);
		}
	});

	it("keys publishers and libraries apart from tools with the same id", () => {
		expect(shareCountId({ targetKind: "brand", targetId: "x" })).toBe(
			"brand:x"
		);
		expect(
			shareCountId({ targetKind: SHARE_ENTRY_KINDS.library, targetId: "x" })
		).toBe("component-library:x");
	});
});

describe("shareEventInput", () => {
	it("takes the three fields and nothing else", () => {
		expect(
			shareEventInput.safeParse({
				kind: "mcp",
				slug: "harbor",
				network: "native",
			}).success
		).toBe(true);
		expect(
			shareEventInput.safeParse({
				kind: "mcp",
				slug: "harbor",
				network: "x",
				userId: "u1",
			}).success
		).toBe(false);
		expect(
			shareEventInput.safeParse({ kind: "mcp", slug: "$where", network: "x" })
				.success
		).toBe(false);
	});
});

describe("publicImageUrl", () => {
	it("keeps https addresses only", () => {
		expect(publicImageUrl("https://cdn.example/logo.png")).toBe(
			"https://cdn.example/logo.png"
		);
		expect(publicImageUrl("http://cdn.example/logo.png")).toBeUndefined();
		expect(publicImageUrl("javascript:alert(1)")).toBeUndefined();
		expect(publicImageUrl("data:image/svg+xml,<svg/>")).toBeUndefined();
		expect(publicImageUrl(42)).toBeUndefined();
		expect(
			publicImageUrl(`https://a.example/${"x".repeat(2100)}`)
		).toBeUndefined();
	});
});
