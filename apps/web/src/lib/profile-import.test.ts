import { describe, expect, test } from "bun:test";
import type { ProfileImportResult } from "@updatenight/types/profile-import";
import { ApiError, OfflineError } from "./api-error";
import {
	addSuggestions,
	chosenCount,
	failedText,
	foundText,
	importedProfile,
	linksOf,
	linksProblem,
	missingText,
	NO_SUGGESTIONS,
	newProfileInput,
	projectBody,
	readErrorText,
	type Suggestions,
	savedText,
	saveErrorText,
	setTagline,
	toggleField,
	toggleProject,
	withStates,
} from "./profile-import";

const BASE = {
	...newProfileInput("ada", "Ada"),
	headline: "Compiler person",
	skills: ["rust"],
	websiteUrl: "https://ada.dev",
};
const DRAFT = { handle: "ada", isPublic: true };

function repo(name: string, tagline = "A thing") {
	return {
		category: "Developer tools",
		description: "",
		source: "GitHub",
		sourceUrl: `https://github.com/ada/${name}`,
		tagline,
		tags: [],
		title: name,
		type: "open-source" as const,
	};
}

function found(changes: Partial<ProfileImportResult>): ProfileImportResult {
	return { fields: [], projects: [], ...changes };
}

function add(result: Partial<ProfileImportResult>, now = NO_SUGGESTIONS) {
	return addSuggestions(now, found(result), BASE);
}

function chosenIds(now: Suggestions): string[] {
	return now.fields.filter((choice) => choice.chosen).map(({ id }) => id);
}

const BIO = {
	field: "bio",
	source: "GitHub",
	value: "I build engines",
} as const;
const OTHER_BIO = { field: "bio", source: "ada.dev", value: "Hi" } as const;
const HEADLINE = {
	field: "headline",
	source: "GitHub",
	value: "Engine maker",
} as const;
const SKILLS = {
	field: "skills",
	source: "GitHub",
	value: "Rust, go",
} as const;

describe("suggestions", () => {
	test("only an empty field starts chosen, and projects never do", () => {
		const now = add({ fields: [BIO, HEADLINE], projects: [repo("moat")] });
		expect(chosenIds(now)).toEqual(["bio I build engines"]);
		expect(now.projects[0].chosen).toBe(false);
	});

	test("what the profile has already is not suggested", () => {
		const now = add({
			fields: [
				{ field: "displayName", source: "GitHub", value: "ada" },
				{ field: "websiteUrl", source: "GitHub", value: "https://ada.dev/" },
				{ field: "skills", source: "GitHub", value: "Rust" },
			],
		});
		expect(now.fields).toEqual([]);
	});

	test("reading twice lists everything once and keeps the choices", () => {
		const first = toggleProject(
			add({ fields: [BIO], projects: [repo("moat")] }),
			"https://github.com/ada/moat"
		);
		expect(add({ fields: [BIO], projects: [repo("moat")] }, first)).toEqual(
			first
		);
	});

	test("a source says when there is nothing new to pick", () => {
		const known = { field: "headline", source: "GitHub" } as const;
		expect(foundText(found({}), BASE)).toContain("nothing to fill in");
		expect(foundText(found({ fields: [BIO] }), BASE)).toContain("Pick what");
		expect(
			foundText(found({ fields: [{ ...known, value: BASE.headline }] }), BASE)
		).toBe("Your profile already has all of this.");
	});

	test("links that fail do not hide what the others gave", () => {
		const failed = ["https://a.example"];
		const nothing =
			"We could not read https://a.example. Some sites do not allow it.";
		expect(failedText(found({ failed }), BASE)).toBe(nothing);
		expect(failedText(found({ failed, fields: [BIO] }), BASE)).toBe(
			`${nothing} Pick what to keep from the rest below.`
		);
	});

	test("one choice for each field", () => {
		const now = add({ fields: [BIO, OTHER_BIO] });
		expect(chosenIds(now)).toEqual(["bio I build engines"]);
		expect(chosenIds(toggleField(now, "bio Hi"))).toEqual(["bio Hi"]);
		expect(chosenIds(toggleField(now, "bio I build engines"))).toEqual([]);
	});

	test("no more than ten projects are chosen", () => {
		const names = Array.from({ length: 11 }, (_, at) => `repo-${at}`);
		let now = add({ projects: names.map((name) => repo(name)) });
		for (const { id } of now.projects) {
			now = toggleProject(now, id);
		}
		expect(chosenCount(now, true)).toBe(10);
		expect(chosenCount(now, false)).toBe(0);
		expect(chosenCount(toggleProject(now, now.projects[0].id), true)).toBe(9);
	});
});

describe("what is saved", () => {
	test("only chosen values change the profile", () => {
		const now = add({ fields: [BIO, HEADLINE, SKILLS] });
		expect(importedProfile(BASE, now, DRAFT)).toEqual({
			...BASE,
			bio: "I build engines",
		});
		const more = toggleField(now, "skills Rust, go");
		expect(importedProfile(BASE, more, DRAFT).skills).toEqual(["rust", "go"]);
	});

	test("the handle and a chosen project need their words first", () => {
		const id = "https://github.com/ada/moat";
		const now = toggleProject(add({ projects: [repo("moat", "")] }), id);
		expect(missingText(now, { handle: "a", isPublic: true })).toContain(
			"handle"
		);
		expect(missingText(now, DRAFT)).toBe("Write one line about moat first.");
		expect(missingText(now, { ...DRAFT, isPublic: false })).toBeNull();
		const named = setTagline(now, id, " Keeps bots out ");
		expect(missingText(named, DRAFT)).toBeNull();
		expect(projectBody(named.projects[0])).toMatchObject({
			description: "Keeps bots out",
			tagline: "Keeps bots out",
			title: "moat",
		});
	});

	test("only the projects left to do stay chosen", () => {
		let now = add({ projects: [repo("a"), repo("b"), repo("c")] });
		for (const { id } of now.projects) {
			now = toggleProject(now, id);
		}
		const after = withStates(now, now.projects, ["added", "existing", "later"]);
		expect(after.projects.map(({ chosen }) => chosen)).toEqual([
			false,
			false,
			true,
		]);
	});
});

describe("after a save", () => {
	test("projects that were there already are told", () => {
		expect(savedText(["added"])).toBe("Your profile is saved");
		expect(savedText(["added", "existing"])).toContain("1 project was");
		expect(savedText(["existing", "existing"])).toContain("2 projects were");
	});
});

describe("links", () => {
	test("are split and counted", () => {
		expect(linksOf("https://a.dev, https://b.dev\nhttps://a.dev ")).toEqual([
			"https://a.dev",
			"https://b.dev",
		]);
		expect(linksProblem([])).toBe("Paste a link first.");
		expect(linksProblem(["1", "2", "3", "4", "5"])).toBeNull();
		expect(linksProblem(["1", "2", "3", "4", "5", "6"])).toContain("up to 5");
	});
});

describe("problems", () => {
	test("are told in plain words", () => {
		const path = "/api/community/profile/import";
		expect(readErrorText("github", new ApiError(404, path))).toBe(
			"There is no public GitHub profile with that name."
		);
		expect(readErrorText("resume", new ApiError(415, path))).toBe(
			"Use a PDF or a plain text file."
		);
		expect(readErrorText("links", new ApiError(429, path))).toContain(
			"in an hour"
		);
		expect(readErrorText("links", new Error("x"))).toBe(
			"We could not read that. Try again in a moment."
		);
		expect(saveErrorText("profile", new ApiError(409, path))).toBe(
			"That handle is already taken."
		);
		const offline = new OfflineError(path);
		expect(saveErrorText("projects", offline)).toBe(offline.message);
	});
});
