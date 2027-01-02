import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { DuplicateCheck } from "../tool-request-dedupe.ts";

// Asking for a tool from the chat follows the rules of the request form.
let repeat: DuplicateCheck = { kind: "new" };
const scheduleReview = mock((_id: string) => undefined);
const submitPublicTool = mock((_input: unknown, _userId: string) =>
	Promise.resolve({ _id: "request-1" })
);
const real = await import("../public-writes.ts");
mock.module("../public-writes.ts", () => ({ ...real, submitPublicTool }));
mock.module("../tool-request-dedupe.ts", () => ({
	checkDuplicate: () => Promise.resolve(repeat),
}));
mock.module("../tool-request-review-run.ts", () => ({ scheduleReview }));

const { requestToolTool } = await import("./agent-tools-request.ts");

const ASK = { name: "Mailparts", url: "https://mailparts.example" };

beforeEach(() => {
	repeat = { kind: "new" };
	scheduleReview.mockClear();
	submitPublicTool.mockClear();
});

describe("asking for a tool from the chat", () => {
	it("shows the name and the link, and stores nothing before the yes", async () => {
		const proposal = await requestToolTool.prepare("ada", ASK);
		expect(proposal).toMatchObject({
			changes: [
				{ after: "Mailparts", label: "Name" },
				{ after: "https://mailparts.example", label: "Link" },
			],
			undo: false,
		});
		expect(submitPublicTool).not.toHaveBeenCalled();

		await requestToolTool.apply("ada", proposal.args);
		expect(submitPublicTool).toHaveBeenCalledWith(ASK, "ada");
		expect(scheduleReview).toHaveBeenCalledWith("request-1");
	});

	it("refuses a tool that is listed, or asked for while the card was open", async () => {
		repeat = {
			entry: {
				entryId: "1",
				kind: "tool",
				name: "Mailparts",
				slug: "mailparts",
			},
			kind: "listed",
		};
		await expect(requestToolTool.prepare("ada", ASK)).rejects.toThrow(
			"already in the directory"
		);
		repeat = { kind: "requested", own: false };
		await expect(requestToolTool.apply("ada", ASK)).rejects.toThrow(
			"already waiting for review"
		);
		expect(submitPublicTool).not.toHaveBeenCalled();
	});

	it("takes only a web address", async () => {
		await expect(
			requestToolTool.prepare("ada", { name: "X", url: "ftp://files.example" })
		).rejects.toThrow("does not fit");
	});
});
