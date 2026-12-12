import { beforeEach, describe, expect, mock, test } from "bun:test";

let sendError: { message: string; name: string } | null = null;
const send = mock(async (_mail: Record<string, unknown>) => ({
	data: sendError ? null : { id: "mail-1" },
	error: sendError,
}));

mock.module("./client.ts", () => ({ resend: { emails: { send } } }));

const { sendTeamNotice, TEAM_INBOX } = await import("./index.tsx");

beforeEach(() => {
	sendError = null;
	send.mockClear();
});

describe("a notice to the team", () => {
	test("goes to the site's own inbox as plain text", async () => {
		await sendTeamNotice({
			replyTo: "buyer@vector.example.test",
			subject: "New sponsor to review",
			text: "Details",
		});

		expect(TEAM_INBOX).toBe("hello@updatenight.com");
		expect(send).toHaveBeenCalledWith({
			from: "Update Night <hello@updatenight.com>",
			to: "hello@updatenight.com",
			subject: "New sponsor to review",
			text: "Details",
			replyTo: "buyer@vector.example.test",
		});
	});

	test("fails loudly when the mailer refuses it", async () => {
		sendError = { message: "bad key", name: "validation_error" };
		await expect(
			sendTeamNotice({ subject: "New sponsor to review", text: "Details" })
		).rejects.toThrow("The notice was not sent: validation_error");
	});
});
