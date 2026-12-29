import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { ApiError } from "@/src/lib/api-error";
import { loadPublisher } from "./publisher-data";

const BRAND = "/api/brands/acme";
const ENTRIES = "/api/brands/acme/entries";
const brand = {
	_id: "b1",
	entryCount: 7,
	name: "Acme",
	newsCount: 2,
	slug: "acme",
	verified: false,
};
const entry = {
	_id: "e1",
	categories: [],
	featured: false,
	kind: "tool",
	name: "Editor",
	pricing: "free",
	slug: "editor",
	sponsored: false,
	tagline: "Edits",
};

/** Answers each path with its value; an Error is thrown. */
function reader(answers: Record<string, unknown>) {
	return <T>(path: string): Promise<T> => {
		const answer = answers[path];
		return answer instanceof Error
			? Promise.reject(answer)
			: Promise.resolve(answer as T);
	};
}

const timeout = Object.assign(new Error("too slow"), { name: "TimeoutError" });
const realError = console.error;
const log = mock((..._args: unknown[]) => undefined);

beforeEach(() => {
	log.mockClear();
	console.error = log;
});

afterEach(() => {
	console.error = realError;
});

describe("loadPublisher", () => {
	it("reads the publisher, its entries and its counts", async () => {
		const data = await loadPublisher(
			"acme",
			reader({ [BRAND]: brand, [ENTRIES]: [entry] })
		);
		expect(data).toMatchObject({
			entries: [{ brand: { name: "Acme", slug: "acme" }, slug: "editor" }],
			entryCount: 1,
			publisher: { name: "Acme" },
			stories: 2,
		});
		expect(log).not.toHaveBeenCalled();
	});

	it("keeps the page and its counts when only the entries are too slow", async () => {
		const data = await loadPublisher(
			"acme",
			reader({ [BRAND]: brand, [ENTRIES]: timeout })
		);
		expect(data).toMatchObject({ entries: null, entryCount: 7, stories: 2 });
		// The server log still says why the list was missing.
		expect(log.mock.calls[0]).toContain(timeout);
	});

	it("shows no failure for a publisher that has no entries", async () => {
		const data = await loadPublisher(
			"acme",
			reader({ [BRAND]: { ...brand, entryCount: 0 }, [ENTRIES]: timeout })
		);
		expect(data).toMatchObject({ entries: [], entryCount: 0 });
	});

	it("passes on a publisher that could not be read", async () => {
		const failure = await loadPublisher(
			"acme",
			reader({ [BRAND]: timeout, [ENTRIES]: [entry] })
		).catch((error: unknown) => error);
		expect(failure).toBe(timeout);
	});

	it("is null for a publisher that does not exist", async () => {
		const missing = new ApiError(404, BRAND);
		expect(
			await loadPublisher(
				"acme",
				reader({ [BRAND]: missing, [ENTRIES]: missing })
			)
		).toBeNull();
	});
});
