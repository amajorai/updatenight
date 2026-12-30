import { describe, expect, test } from "bun:test";
import { createAnswer, createPublisherErrorMessage } from "./org-create-error";

describe("Create publisher error message", () => {
	test("shows the publisher limit message of the server as it is", () => {
		const message =
			"Your Free plan includes 1 publisher, and you already have it. Upgrade to Pro to run up to 5 publishers.";
		expect(
			createPublisherErrorMessage(
				{ code: "PUBLISHER_LIMIT_REACHED", message, status: 403 },
				"a-major"
			)
		).toBe(message);
	});

	test("never shows the raw better-auth permission text (#277)", () => {
		const message = createPublisherErrorMessage(
			{
				code: "YOU_ARE_NOT_ALLOWED_TO_CREATE_A_NEW_ORGANIZATION",
				message: "You are not allowed to create a new organization",
				status: 403,
			},
			"a-major"
		);
		expect(message).not.toContain("organization");
		expect(message).toBe("This account cannot create publishers.");
	});

	test("names the taken address", () => {
		expect(
			createPublisherErrorMessage(
				{ code: "ORGANIZATION_ALREADY_EXISTS", status: 400 },
				"a-major"
			)
		).toBe("The address a-major is already taken. Try a different name.");
	});

	test("says what to do on a lost session or too many tries", () => {
		expect(createPublisherErrorMessage({ status: 401 }, "x")).toContain(
			"Sign in again"
		);
		expect(createPublisherErrorMessage({ status: 429 }, "x")).toContain(
			"Wait a minute"
		);
	});

	test("a lost connection is an answer with words, not a dialog that hangs", async () => {
		const { data, error } = await createAnswer(() =>
			Promise.reject(new TypeError("Failed to fetch"))
		);
		expect(data).toBeNull();
		expect(createPublisherErrorMessage(error ?? {}, "x")).toBe(
			"Could not reach Update Night. Check your connection, then try again."
		);
	});

	test("hands on what the server answers", async () => {
		const answer = { data: { id: "team-1" }, error: null };
		expect(await createAnswer(() => Promise.resolve(answer))).toEqual(answer);
	});

	test("falls back to the server message, then to a plain one", () => {
		expect(createPublisherErrorMessage({ message: "Name too long" }, "x")).toBe(
			"Name too long"
		);
		expect(createPublisherErrorMessage({}, "x")).toBe(
			"Could not create the publisher. Try again."
		);
	});
});
