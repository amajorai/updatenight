// The image optimizer of Next keeps only pictures that load, so a picture that
// is gone from its site was asked for again on every view and at every size.
// patches/next@16.4.5.patch makes it remember that answer; these tests hold
// that in place (#259).
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	test,
} from "bun:test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fetchExternalImage } from "next/dist/server/image-optimizer";

const HOUR_MS = 3_600_000;
const MAX_BYTES = 1_000_000;
const realNow = Date.now;

let server: Server;
let base = "";
let asked: string[] = [];

/** Answers with the number the path starts with; /to/404 redirects to /404. */
beforeAll(async () => {
	server = createServer((request, response) => {
		const path = request.url ?? "/";
		asked.push(path);
		if (path.startsWith("/to/")) {
			response.writeHead(302, { location: path.slice(3) });
			response.end();
			return;
		}
		response.writeHead(Number(path.slice(1, 4)), {
			"content-type": "image/png",
		});
		response.end("picture");
	});
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve())
	);
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
	server.close();
});

afterEach(() => {
	asked = [];
	Date.now = realNow;
});

/** The status the optimizer answers with: 200, or the one of its error. */
async function load(path: string): Promise<number> {
	try {
		await fetchExternalImage(`${base}${path}`, true, MAX_BYTES);
		return 200;
	} catch (error) {
		return (error as { statusCode: number }).statusCode;
	}
}

describe("pictures that other sites no longer give", () => {
	for (const status of [401, 403, 404, 410]) {
		test(`a ${status} is asked for once and keeps its answer`, async () => {
			const path = `/${status}/once.png`;
			expect(await load(path)).toBe(status);
			expect(await load(path)).toBe(status);
			expect(asked).toEqual([path]);
		});
	}

	test("a picture that is gone behind a redirect is asked for once", async () => {
		expect(await load("/to/404/moved.png")).toBe(404);
		expect(await load("/to/404/moved.png")).toBe(404);
		expect(asked).toEqual(["/to/404/moved.png", "/404/moved.png"]);
	});

	test("a busy or broken site is asked again", async () => {
		for (const status of [429, 500, 503]) {
			const path = `/${status}/again.png`;
			expect(await load(path)).toBe(status);
			expect(await load(path)).toBe(status);
		}
		expect(asked).toHaveLength(6);
	});

	test("a picture that loads is not held back", async () => {
		expect(await load("/200/fine.png")).toBe(200);
		expect(await load("/200/fine.png")).toBe(200);
		expect(asked).toHaveLength(2);
	});

	test("a gone picture gets a new chance after a day, a refused one after 6 hours", async () => {
		await load("/404/later.png");
		await load("/403/later.png");
		const start = realNow();
		Date.now = () => start + 7 * HOUR_MS;
		await load("/404/later.png");
		await load("/403/later.png");
		expect(asked).toEqual([
			"/404/later.png",
			"/403/later.png",
			"/403/later.png",
		]);
		Date.now = () => start + 25 * HOUR_MS;
		await load("/404/later.png");
		expect(asked).toHaveLength(4);
	});
});
