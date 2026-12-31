import { describe, expect, it } from "bun:test";
import type { SharedStackSummary } from "@updatenight/types/stack";
import { renderToStaticMarkup } from "react-dom/server";
import { SharedStacksSection } from "./shared-stacks-section";

const nothing = () => undefined;

function section(failed: boolean, stacks: SharedStackSummary[] = []) {
	return renderToStaticMarkup(
		<SharedStacksSection
			failed={failed}
			onChange={nothing}
			onRetry={nothing}
			selected={[]}
			stacks={stacks}
		/>
	);
}

describe("SharedStacksSection", () => {
	it("draws nothing for a person without shared stacks", () => {
		expect(section(false)).toBe("");
	});

	it("says when the list could not be loaded, with a way to try again", () => {
		const html = section(true);
		expect(html).toContain("Shared from your stack");
		expect(html).toContain("We could not load your shared stacks.");
		expect(html).toContain("Try again");
	});
});
