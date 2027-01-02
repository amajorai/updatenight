import "./select-test-env.ts";
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { runNewsletterCommand } from "./command.ts";
import { TEST_SEND_USAGE } from "./internal-test-send.ts";

const printed = spyOn(console, "log").mockImplementation(() => undefined);

afterEach(() => {
	printed.mockClear();
});

describe("bun run bulk newsletter", () => {
	it("hands test-send and its options to the internal test send", async () => {
		expect(await runNewsletterCommand(["test-send", "--help"])).toBe(0);
		expect(printed).toHaveBeenCalledWith(TEST_SEND_USAGE);
	});

	it("refuses other options before it connects", async () => {
		await expect(
			runNewsletterCommand(["--to", "a@example.com"])
		).rejects.toThrow(
			"newsletter takes no options other than banners and test-send --to <address>"
		);
	});
});
