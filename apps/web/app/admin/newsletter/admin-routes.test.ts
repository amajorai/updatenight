import { beforeEach, describe, expect, mock, test } from "bun:test";

/**
 * The two route handlers of the admin newsletter (the import upload and the
 * reader CSV) check the admin themselves and read no body before that. The
 * session and the API are stand-ins; the handlers and their checks are real.
 */

type Session = { user: { email: string; id: string; role?: string } } | null;
let session: Session = null;
let checkFails = false;
const apiCalls: { body: unknown; path: string }[] = [];

mock.module("@/src/lib/auth-server", () => ({
	getServerSession: () =>
		checkFails
			? Promise.reject(new Error("no answer"))
			: Promise.resolve(session),
}));
mock.module("./newsletter-fetch", () => ({
	adminApiRequest: (path: string, init: RequestInit = {}) => {
		apiCalls.push({ path, body: init.body });
		return Promise.resolve(
			path.endsWith(".csv")
				? new Response("address,status\r\n", { status: 200 })
				: Response.json({ added: 2 })
		);
	},
	refusalMessage: () => Promise.resolve("refused"),
}));

const { POST } = await import("./import/route");
const { GET } = await import("./subscribers.csv/route");
const { IMPORT_BODY_LIMIT_BYTES, readBodyCapped } = await import(
	"./admin-route"
);

const ADMIN: Session = {
	user: { id: "u1", email: "admin@example.com", role: "admin" },
};
const NOT_ADMINS: [string, Session, number][] = [
	["signed out", null, 401],
	["a user", { user: { id: "u2", email: "user@example.com" } }, 403],
	[
		"an editor",
		{ user: { id: "u3", email: "editor@example.com", role: "editor" } },
		403,
	],
	[
		"an unknown role",
		{ user: { id: "u4", email: "other@example.com", role: "constructor" } },
		403,
	],
];
const MB = 1024 * 1024;
const URL = "https://updatenight.test/admin/newsletter/import";

/** A body that is sent in pieces without a length; counts what was taken. */
function endless(pieceBytes: number) {
	const taken = { cancelled: false, pieces: 0 };
	const piece = new Uint8Array(pieceBytes).fill(97);
	const stream = new ReadableStream<Uint8Array>(
		{
			pull(controller) {
				taken.pieces++;
				controller.enqueue(piece);
			},
			cancel() {
				taken.cancelled = true;
			},
		},
		{ highWaterMark: 0 }
	);
	return { stream, taken };
}

function upload(body: BodyInit, headers: Record<string, string> = {}) {
	return new Request(URL, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body,
		duplex: "half",
	} as RequestInit);
}

beforeEach(() => {
	session = null;
	checkFails = false;
	apiCalls.length = 0;
});

describe("the import upload route", () => {
	test("answers 401 or 403 to anyone but an admin and never reads the body", async () => {
		for (const [, who, status] of NOT_ADMINS) {
			session = who;
			const { stream, taken } = endless(MB);
			const request = upload(stream);
			const response = await POST(request);
			expect(response.status).toBe(status);
			expect(response.headers.get("cache-control")).toBe("no-store");
			expect(request.bodyUsed).toBe(false);
			expect(taken.pieces).toBe(0);
			const answer = (await response.json()) as { error: string };
			expect(answer.error).toContain("admin account");
		}
		expect(apiCalls).toEqual([]);
	});

	test("answers 503 when the session cannot be checked, not 401", async () => {
		checkFails = true;
		const { stream, taken } = endless(MB);
		const response = await POST(upload(stream));
		expect(response.status).toBe(503);
		expect(taken.pieces).toBe(0);
		expect((await GET()).status).toBe(503);
		expect(apiCalls).toEqual([]);
	});

	test("passes an admin's list on to the API", async () => {
		session = ADMIN;
		const body = JSON.stringify({
			csv: "made-up.reader@example.com",
			source: "substack",
			dryRun: true,
		});
		const response = await POST(upload(body));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ added: 2 });
		expect(apiCalls).toEqual([{ path: "/api/admin/newsletter/import", body }]);
	});

	test("refuses a body by its declared length without reading it", async () => {
		session = ADMIN;
		const { stream, taken } = endless(MB);
		const request = upload(stream, {
			"content-length": String(IMPORT_BODY_LIMIT_BYTES + 1),
		});
		const response = await POST(request);
		expect(response.status).toBe(413);
		expect(request.bodyUsed).toBe(false);
		expect(taken.pieces).toBe(0);
		expect(apiCalls).toEqual([]);
	});

	test("cuts a body without a length off at the limit, with 413", async () => {
		session = ADMIN;
		const { stream, taken } = endless(MB);
		const request = upload(stream);
		expect(request.headers.get("content-length")).toBeNull();
		const response = await POST(request);
		expect(response.status).toBe(413);
		expect(await response.json()).toEqual({
			error:
				"The list is too large for one upload: split it and import the parts",
		});
		// The first piece over the limit ended the read: 9 pieces of 1 MB fit
		// under 9.5 MB, the 10th was dropped and the sender was told to stop.
		expect(taken.pieces).toBe(10);
		expect(taken.cancelled).toBe(true);
		expect(apiCalls).toEqual([]);
	});

	test("has its limit under the 10 MB Next hands a route behind the proxy", async () => {
		// A body Next cut off at 10 MB is still over the limit, so it is
		// refused and never passed on as a damaged list.
		expect(IMPORT_BODY_LIMIT_BYTES).toBeLessThan(10 * MB);
		expect(IMPORT_BODY_LIMIT_BYTES).toBeGreaterThan(8 * MB);
		session = ADMIN;
		const cutOff = new Uint8Array(10 * MB).fill(97);
		const response = await POST(upload(cutOff));
		expect(response.status).toBe(413);
		expect(apiCalls).toEqual([]);
	});
});

describe("readBodyCapped", () => {
	test("reads a body at the limit whole, pieces of one character included", async () => {
		// A character of several bytes that falls across two pieces.
		const bytes = new TextEncoder().encode('{"csv":"zoë@example.com"}');
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				for (const byte of bytes) {
					controller.enqueue(new Uint8Array([byte]));
				}
				controller.close();
			},
		});
		expect(await readBodyCapped(upload(stream), bytes.byteLength)).toBe(
			'{"csv":"zoë@example.com"}'
		);
		expect(
			await readBodyCapped(upload("123456"), "123456".length - 1)
		).toBeNull();
		expect(await readBodyCapped(new Request(URL), 10)).toBe("");
	});
});

describe("the reader CSV route", () => {
	test("answers 401 or 403 to anyone but an admin and asks the API nothing", async () => {
		for (const [, who, status] of NOT_ADMINS) {
			session = who;
			const response = await GET();
			expect(response.status).toBe(status);
			expect(response.headers.get("content-type")).toBe(
				"text/plain; charset=utf-8"
			);
			expect(await response.text()).toContain("admin account");
		}
		expect(apiCalls).toEqual([]);
	});

	test("streams the CSV to an admin", async () => {
		session = ADMIN;
		const response = await GET();
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe(
			"text/csv; charset=utf-8"
		);
		expect(await response.text()).toBe("address,status\r\n");
		expect(apiCalls.map((call) => call.path)).toEqual([
			"/api/admin/newsletter/subscribers.csv",
		]);
	});
});
