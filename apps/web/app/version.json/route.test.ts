import { describe, expect, test } from "bun:test";

import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { GIT_SHA } from "@/src/lib/trace/build-info";

import { dynamic, GET } from "./route";

describe("/version.json", () => {
	test("answers this build's id, the one the page carries, and its commit", async () => {
		const response = GET();
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ build: BUILD_ID, commit: GIT_SHA });
	});

	test("is never kept: no-cache, and asked of the site on every request", () => {
		expect(GET().headers.get("Cache-Control")).toBe("private, no-cache");
		expect(dynamic).toBe("force-dynamic");
	});
});
