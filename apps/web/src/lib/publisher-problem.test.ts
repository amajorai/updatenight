import { describe, expect, it } from "bun:test";
import { publisherProblem } from "./publisher-problem";

describe("why the settings of a publisher cannot be shown", () => {
	it("calls only a publisher that does not exist missing", () => {
		expect(publisherProblem({ status: 400 })).toBe("missing");
		expect(publisherProblem({ status: 404 })).toBe("missing");
	});

	it("tells somebody outside the team so", () => {
		expect(publisherProblem({ status: 403 })).toBe("not-on-team");
	});

	it("calls the rest a failure to try again", () => {
		expect(publisherProblem({ status: 429 })).toBe("failed");
		expect(publisherProblem({ status: 500 })).toBe("failed");
		expect(publisherProblem({ status: 0 })).toBe("failed");
		expect(publisherProblem(null)).toBe("failed");
	});
});
