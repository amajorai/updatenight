import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SetupForm } from "./onboard-form";
import type { SponsorSetup } from "./setup";

const TOOL = { id: "a".repeat(24), name: "Vector Search" };

function form(setup: Partial<SponsorSetup>): string {
	return renderToStaticMarkup(
		<SetupForm
			setup={{ entry: null, kind: null, slot: "spotlight", ...setup }}
			token="onboard-1"
		/>
	);
}

describe("the setup form after checkout", () => {
	test("asks which tool a category place or a featured listing is for", () => {
		const category = form({ slot: "starter", kind: "skill" });
		expect(category).toContain("Your tool on Update Night");
		expect(category).toContain("“Agent skills”");
		expect(category).toContain("My tool is not on Update Night yet");
		expect(form({})).toContain("Your tool on Update Night");
	});

	test("does not ask for one on the home page, where the card is shown", () => {
		const html = form({ slot: "platinum" });
		expect(html).toContain("Company Name");
		expect(html).not.toContain("Your tool on Update Night");
		expect(html).not.toContain("not on Update Night yet");
	});

	test("opens with what the sponsor saved before", () => {
		const html = form({
			saved: { adCopy: "Search for agents", companyName: "Vector Co" },
		});
		expect(html).toContain('value="Vector Co"');
		expect(html).toContain("Search for agents");
		expect(html).toContain("17/150 characters");
	});

	test("shows the tool that is linked already", () => {
		const html = form({ entry: TOOL });
		expect(html).toContain('value="Vector Search"');
		expect(html).not.toContain("not on Update Night yet");
	});
});
