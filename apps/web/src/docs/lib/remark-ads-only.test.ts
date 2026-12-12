import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { remarkAdsOnly } from "./remark-ads-only";

const ADS_ONLY_BLOCK = /<AdsOnly>[\s\S]*?<\/AdsOnly>/g;

function page() {
	return {
		type: "root",
		children: [
			{ type: "paragraph", children: [{ type: "text", value: "Free" }] },
			{
				type: "mdxJsxFlowElement",
				name: "AdsOnly",
				children: [
					{
						type: "heading",
						children: [{ type: "text", value: "For makers" }],
					},
					{ type: "paragraph", children: [{ type: "text", value: "$499" }] },
				],
			},
			{ type: "mdxJsxFlowElement", name: "Callout", children: [] },
		],
	};
}

describe("remarkAdsOnly", () => {
	test("drops the block while the plans are off", () => {
		const tree = page();
		remarkAdsOnly({ ads: false })(tree);
		expect(JSON.stringify(tree)).not.toContain("For makers");
		expect(JSON.stringify(tree)).not.toContain("$499");
		expect(tree.children.map((node) => node.type)).toEqual([
			"paragraph",
			"mdxJsxFlowElement",
		]);
	});

	test("unwraps the block while the plans are on, keeping its headings", () => {
		const tree = page();
		remarkAdsOnly({ ads: true })(tree);
		expect(tree.children.map((node) => node.type)).toEqual([
			"paragraph",
			"heading",
			"paragraph",
			"mdxJsxFlowElement",
		]);
		expect(JSON.stringify(tree)).not.toContain("AdsOnly");
	});

	test("the pricing page keeps what makers can buy inside the block", () => {
		const source = readFileSync(
			join(import.meta.dirname, "../../../content/docs/user-guide/pricing.mdx"),
			"utf8"
		);
		const outside = source.replace(ADS_ONLY_BLOCK, "");
		for (const word of ["sponsor", "Featured listing", "/advertise"]) {
			expect(outside).not.toContain(word);
		}
	});

	test("the docs build runs it", () => {
		const config = readFileSync(
			join(import.meta.dirname, "../../../source.config.ts"),
			"utf8"
		);
		expect(config).toContain("remarkAdsOnly");
	});
});
