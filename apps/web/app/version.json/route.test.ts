import { describe, expect, test } from "bun:test";

import { BUILD_ID } from "@/src/lib/fresh/build-id";

import { dynamic, GET } from "./route";

describe("/version.json", () => {
	test("answers this build's id, the one the page carries", async () => {
		const response = GET();
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ build: BUILD_ID });
	});

	test("is never kept: no-cache, and asked of the site on every request", () => {
		expect(GET().headers.get("Cache-Control")).toBe("private, no-cache");
		expect(dynamic).toBe("force-dynamic");
	});
});
