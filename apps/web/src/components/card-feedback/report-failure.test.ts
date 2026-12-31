import { describe, expect, test } from "bun:test";
import { ApiError } from "@/src/lib/api-error";
import { reportFailure } from "./report-failure";

const failed = (status: number) =>
	reportFailure(new ApiError(status, "/api/reports"), "story");

describe("reportFailure", () => {
	test("does not ask to try again for something that is gone", () => {
		expect(failed(404)).toBe("This story is no longer here.");
	});

	test("says when it was too much, and else to try again", () => {
		expect(failed(429)).toBe(
			"You've sent a lot of reports. Try again in a while."
		);
		expect(failed(500)).toBe("Couldn't send the report. Try again.");
		expect(reportFailure(new TypeError("offline"), "post")).toBe(
			"Couldn't send the report. Try again."
		);
	});
});
