import { describe, expect, it } from "bun:test";
import {
	isRequestId,
	newRequestId,
	REQUEST_ID_HEADER,
	requestIdOrNew,
} from "./request-id.ts";

const CROCKFORD_ID = /^[0-9a-hjkmnp-tv-z]{12}$/;
const NEW_ID = /^[0-9a-z]{12}$/;

describe("request ids", () => {
	it("makes 12 character ids that read back well", () => {
		const seen = new Set<string>();
		for (let i = 0; i < 500; i++) {
			const id = newRequestId();
			expect(id).toMatch(CROCKFORD_ID);
			seen.add(id);
		}
		expect(seen.size).toBe(500);
		expect(REQUEST_ID_HEADER).toBe("x-request-id");
	});

	it("keeps a well formed id and replaces anything else", () => {
		for (const good of [
			"7kq2m9xd4tpa",
			"3f2a9c1e-8b7d-4e6f-a5c4-b3d2e1f0a9b8",
			"a6994f4d593df8ff-SIN",
		]) {
			expect(isRequestId(good)).toBe(true);
			expect(requestIdOrNew(good)).toBe(good);
		}
		for (const bad of [
			"",
			"short",
			"has space here",
			"line\nbreak-1234",
			"<script>alert(1)</script>",
			"x".repeat(65),
			"-starts-with-dash",
		]) {
			expect(isRequestId(bad)).toBe(false);
			expect(requestIdOrNew(bad)).toMatch(NEW_ID);
		}
		expect(requestIdOrNew(null)).toMatch(NEW_ID);
		expect(requestIdOrNew(undefined)).toMatch(NEW_ID);
	});
});
