import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { startVectorStore } from "./vector-store.ts";

function recorder() {
	const calls = { bootstrap: 0, errors: [] as unknown[] };
	return {
		calls,
		bootstrap: () => {
			calls.bootstrap++;
			return Promise.resolve();
		},
		onError: (error: unknown) => {
			calls.errors.push(error);
		},
	};
}

describe("startVectorStore", () => {
	test("does not touch Postgres when POSTGRES_URL is not set", async () => {
		const { calls, bootstrap, onError } = recorder();
		expect(await startVectorStore({}, bootstrap, onError)).toBe(false);
		expect(calls.bootstrap).toBe(0);
		expect(calls.errors).toEqual([]);
	});

	test("treats a blank POSTGRES_URL as not set", async () => {
		const { calls, bootstrap, onError } = recorder();
		for (const value of ["", "   "]) {
			expect(
				await startVectorStore({ POSTGRES_URL: value }, bootstrap, onError)
			).toBe(false);
		}
		expect(calls.bootstrap).toBe(0);
	});

	test("prepares the store once when POSTGRES_URL is set", async () => {
		const { calls, bootstrap, onError } = recorder();
		const source = { POSTGRES_URL: "postgresql://user:pass@db:5432/un" };
		expect(await startVectorStore(source, bootstrap, onError)).toBe(true);
		expect(calls.bootstrap).toBe(1);
		expect(calls.errors).toEqual([]);
	});

	test("reports a failed start and does not reject", async () => {
		const failure = new Error("connect ECONNREFUSED");
		const errors: unknown[] = [];
		const ready = await startVectorStore(
			{ POSTGRES_URL: "postgresql://db/un" },
			() => Promise.reject(failure),
			(error) => {
				errors.push(error);
			}
		);
		expect(ready).toBe(false);
		expect(errors).toEqual([failure]);
	});

	test("the server start goes through it, not through bootstrapPg directly", () => {
		const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
		expect(source).toContain("startVectorStore(process.env, bootstrapPg)");
		expect(source).not.toContain("bootstrapPg()");
	});
});
