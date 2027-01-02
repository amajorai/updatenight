import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { IMPORT_STEP_COPY } from "@/src/lib/profile-import";
import { type OnboardingCandidate, STEP_COPY } from "@/src/lib/self-library";
import { ImportStep } from "./import-step";
import { PickTile } from "./pick-tile";
import { StepActions } from "./step-actions";

const noop = () => undefined;

const CANDIDATE: OnboardingCandidate = {
	categories: [],
	href: "/tools/moat",
	id: "1",
	kind: "tool",
	logo: "https://example.com/moat.png",
	name: "moat",
	slug: "moat",
};

function actions(last: boolean, disabled = false) {
	return renderToStaticMarkup(
		<StepActions
			count={2}
			disabled={disabled}
			last={last}
			onContinue={noop}
			onSkip={noop}
		/>
	);
}

function tile(picked: boolean, broken = false) {
	return renderToStaticMarkup(
		<PickTile
			broken={broken}
			candidate={CANDIDATE}
			fresh={false}
			onBroken={noop}
			onRemove={noop}
			onToggle={noop}
			picked={picked}
			slot={0}
		/>
	);
}

describe("the foot of an onboarding step", () => {
	test("holds Skip and one main action, and nothing else to press", () => {
		const html = actions(false);
		expect(html.match(/<button/g)).toHaveLength(2);
		expect(html).toContain(">Skip</button>");
		expect(html).toContain(">Continue</button>");
	});

	test("the last step opens the feed", () => {
		expect(actions(true)).toContain(">Show my feed</button>");
	});

	test("the count is there for screen readers only", () => {
		expect(actions(false)).toContain(
			'<p aria-live="polite" class="sr-only">2 selected</p>'
		);
	});

	test("both buttons rest while the page leaves", () => {
		expect(actions(true, true).match(/disabled=""/g)).toHaveLength(2);
	});
});

describe("the profile step", () => {
	const html = renderToStaticMarkup(
		<ImportStep
			heading={null}
			importer={{ defaultHandle: "ada", defaultName: "Ada", profile: null }}
			leaving={false}
			onDone={noop}
		/>
	);

	test("can be skipped, and opens the feed when nothing is chosen", () => {
		expect(html).toContain(IMPORT_STEP_COPY.title);
		expect(html).toContain(">Skip</button>");
		expect(html).toContain(">Show my feed</button>");
	});

	test("finishes when what was pressed before waits on another page", () => {
		const back = renderToStaticMarkup(
			<ImportStep
				goesBack
				heading={null}
				importer={{ defaultHandle: "ada", defaultName: "Ada", profile: null }}
				leaving={false}
				onDone={noop}
			/>
		);
		expect(back).toContain(">Finish</button>");
		expect(back).not.toContain("Show my feed");
	});

	test("says nothing of a resume before the server says it is on", () => {
		expect(html.toLowerCase()).not.toContain("resume");
	});
});

describe("an onboarding tile", () => {
	test("says whether it is picked", () => {
		expect(tile(true)).toContain('aria-pressed="true"');
		expect(tile(false)).toContain('aria-pressed="false"');
	});

	test("shows the first letter when its logo does not load", () => {
		expect(tile(false)).toContain("<img");
		expect(tile(false, true)).not.toContain("<img");
		expect(tile(false, true)).toContain(">M</span>");
	});

	test("offers the swap only while it is not picked", () => {
		expect(tile(false)).toContain('aria-label="Hide moat and show another"');
		expect(tile(true)).not.toContain("data-pick-remove");
	});
});

describe("the words of the steps", () => {
	test("the first explains what a pick does, the next two only ask", () => {
		expect(STEP_COPY.tools.lead).toBeTruthy();
		expect(STEP_COPY.build.lead).toBeUndefined();
		expect(STEP_COPY.news.lead).toBeUndefined();
	});
});
