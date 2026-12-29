import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	addSuggestions,
	NO_SUGGESTIONS,
	newProfileInput,
	type Suggestions,
} from "@/src/lib/profile-import";
import { ImportReview } from "./import-review";
import { ImportSources } from "./import-sources";

const noop = () => undefined;
const later = () => Promise.resolve();

function sources(linked: boolean, resume: boolean) {
	return renderToStaticMarkup(
		<ImportSources
			profileImport={{
				note: { isProblem: true, source: "links", text: "Paste a link first." },
				readGithub: later,
				reading: null,
				readLinks: later,
				readResume: later,
				status: { github: { linked }, resume },
			}}
		/>
	);
}

function review(suggestions: Suggestions, isPublic = true) {
	return renderToStaticMarkup(
		<ImportReview
			profileImport={{
				base: { ...newProfileInput("ada", "Ada"), bio: "Old words" },
				draft: { handle: "ada", isPublic },
				isNew: true,
				saveProblem: null,
				setDraft: noop,
				setSuggestions: noop,
				suggestions,
			}}
		/>
	);
}

const FOUND = addSuggestions(
	NO_SUGGESTIONS,
	{
		fields: [{ field: "bio", source: "GitHub", value: "New words" }],
		projects: [
			{
				category: "Developer tools",
				description: "",
				source: "GitHub",
				sourceUrl: "https://github.com/ada/moat",
				tagline: "Keeps bots out",
				tags: [],
				title: "moat",
				type: "open-source",
			},
		],
	},
	{ ...newProfileInput("ada", "Ada"), bio: "Old words" }
);

describe("the sources of an import", () => {
	test("the resume shows only when the server has it on", () => {
		expect(sources(true, false)).not.toContain("Resume");
		expect(sources(true, true)).toContain("Choose file");
	});

	test("without a connected GitHub it asks for a username", () => {
		expect(sources(false, false)).toContain('name="username"');
		expect(sources(true, false)).not.toContain('name="username"');
	});

	test("a problem shows under its own source", () => {
		expect(sources(true, false).match(/Paste a link first/g)).toHaveLength(1);
	});
});

describe("the review of an import", () => {
	test("is not there before anything was found", () => {
		expect(review(NO_SUGGESTIONS)).toBe("");
	});

	test("shows what a value replaces, and a handle for a first profile", () => {
		const html = review(FOUND);
		expect(html).toContain("New words");
		expect(html).toContain("Old words");
		expect(html).toContain('id="import-handle"');
	});

	test("a hidden profile can not take projects", () => {
		expect(review(FOUND)).not.toContain('disabled=""');
		expect(review(FOUND, false)).toContain("Make your profile public");
		expect(review(FOUND, false)).toContain('disabled=""');
	});
});
