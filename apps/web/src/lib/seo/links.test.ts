import { describe, expect, test } from "bun:test";
import { outboundRel } from "./links";

describe("outbound link rel", () => {
	test("user shared links are ugc nofollow, paid ones sponsored, never both", () => {
		expect(outboundRel()).toBe("ugc nofollow noopener noreferrer");
		expect(outboundRel({ sponsored: false })).toBe(
			"ugc nofollow noopener noreferrer"
		);
		const paid = outboundRel({ sponsored: true }).split(" ");
		expect(paid).toContain("sponsored");
		expect(paid).not.toContain("ugc");
		expect(paid).toContain("noopener");
	});
});
