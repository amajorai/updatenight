import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import worker from "./outreach-mail-worker.ts";

const ENV = {
	APP_URL: "https://api.example.test",
	FALLBACK_ADDRESS: "fallback@example.test",
	OUTREACH_INBOUND_SECRET: "outreach-inbound-test-secret-0123456789",
};
// The same vector is in packages/api/src/routes/outreach-webhooks.test.ts:
// the app takes the signature that the Worker makes here.
const VECTOR_TIME = 1_797_213_600_000;
const VECTOR_MAIL =
	"From: Reader <reader@example.test>\r\nTo: Sender <sender@example.test>\r\nSubject: Re: Your project\r\nMessage-ID: <vector-1@example.test>\r\n\r\nNo thanks.\r\n";
const VECTOR_SIGNATURE =
	"v1=92ab740232369e09042b11e742710b04aaf8e486601f5e07900715e0b4244a3c";
const MAX_MAIL_BYTES = 1024 * 1024;

const realFetch = globalThis.fetch;
const realError = console.error;
let posts: { body: Uint8Array; headers: Headers; url: string }[] = [];
let logged: string[] = [];

/** The app answers with these statuses in turn; 0 is no answer at all. */
function appAnswers(...statuses: number[]) {
	const left = [...statuses];
	globalThis.fetch = ((url: string, init: RequestInit) => {
		posts.push({
			body: init.body as Uint8Array,
			headers: new Headers(init.headers),
			url,
		});
		const status = left.shift() ?? 0;
		return status === 0
			? Promise.reject(new TypeError("network"))
			: Promise.resolve(new Response(null, { status }));
	}) as unknown as typeof fetch;
}

function received(mail: string | Uint8Array<ArrayBuffer>, forwards = true) {
	const forwarded: { app: string | null; to: string }[] = [];
	return {
		forwarded,
		message: {
			forward(to: string, headers?: Headers) {
				if (!forwards) {
					return Promise.reject(new Error("not verified"));
				}
				forwarded.push({ app: headers?.get("x-outreach-app") ?? null, to });
				return Promise.resolve();
			},
			raw: new Blob([mail]).stream(),
		},
	};
}

beforeEach(() => {
	posts = [];
	logged = [];
	console.error = (...values: unknown[]) => {
		logged.push(values.join(" "));
	};
	setSystemTime(new Date(VECTOR_TIME));
});

afterEach(() => {
	globalThis.fetch = realFetch;
	console.error = realError;
	setSystemTime();
});

test("posts the raw mail with its signature, and forwards it", async () => {
	appAnswers(200);
	const { forwarded, message } = received(VECTOR_MAIL);
	await worker.email(message, ENV);

	expect(posts).toHaveLength(1);
	expect(posts[0]?.url).toBe(
		"https://api.example.test/api/outreach/webhooks/mail"
	);
	expect(new TextDecoder().decode(posts[0]?.body)).toBe(VECTOR_MAIL);
	expect(posts[0]?.headers.get("x-outreach-timestamp")).toBe(
		String(VECTOR_TIME)
	);
	expect(posts[0]?.headers.get("x-outreach-signature")).toBe(VECTOR_SIGNATURE);
	expect(forwarded).toEqual([{ app: "stored", to: ENV.FALLBACK_ADDRESS }]);
});

test("tries a server error once more, and marks what the app did not take", async () => {
	appAnswers(502, 200);
	const second = received(VECTOR_MAIL);
	await worker.email(second.message, ENV);
	expect(posts).toHaveLength(2);
	expect(second.forwarded[0]?.app).toBe("stored");

	appAnswers(0, 503);
	const down = received(VECTOR_MAIL);
	await worker.email(down.message, ENV);
	expect(posts).toHaveLength(4);
	expect(down.forwarded[0]?.app).toBe("failed");
});

test("does not repeat a post that the app refused", async () => {
	appAnswers(401);
	const { forwarded, message } = received(VECTOR_MAIL);
	await worker.email(message, ENV);
	expect(posts).toHaveLength(1);
	expect(forwarded[0]?.app).toBe("failed");
});

test("accepts the mail when only the forward fails", async () => {
	appAnswers(200);
	await worker.email(received(VECTOR_MAIL, false).message, ENV);
	expect(posts).toHaveLength(1);
});

test("fails when nobody took the mail, so the sender tries again", async () => {
	appAnswers(503, 503);
	const { message } = received(VECTOR_MAIL, false);
	await expect(worker.email(message, ENV)).rejects.toThrow("Neither");
});

test("posts nothing without a secret or an https address", async () => {
	appAnswers(200, 200);
	for (const env of [
		{ ...ENV, OUTREACH_INBOUND_SECRET: "" },
		{ ...ENV, APP_URL: "http://api.example.test" },
		{ ...ENV, APP_URL: undefined },
	]) {
		const { forwarded, message } = received(VECTOR_MAIL);
		await worker.email(message, env);
		expect(forwarded[0]?.app).toBe("failed");
	}
	expect(posts).toEqual([]);
});

test("cuts a long mail at the limit of the app", async () => {
	appAnswers(200);
	const { message } = received(new Uint8Array(MAX_MAIL_BYTES + 5000));
	await worker.email(message, ENV);
	expect(posts[0]?.body.byteLength).toBe(MAX_MAIL_BYTES);
});

test("logs no address and nothing of the mail", async () => {
	appAnswers(503, 0);
	await worker.email(received(VECTOR_MAIL).message, ENV);
	expect(logged.length).toBeGreaterThan(0);
	expect(logged.join(" ")).not.toContain("@");
});
