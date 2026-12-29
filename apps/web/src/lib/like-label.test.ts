import { describe, expect, it } from "bun:test";
import { likeLabel } from "./like-label";

describe("the name of a Like button", () => {
	it("is Like with no likes, and says the count from 1 up", () => {
		expect(likeLabel(0)).toBe("Like");
		expect(likeLabel(1)).toBe("Like, 1 like");
		expect(likeLabel(3)).toBe("Like, 3 likes");
		expect(likeLabel(1234)).toBe("Like, 1,234 likes");
	});
});
