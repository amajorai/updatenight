import { describe, expect, it } from "bun:test";
import type { PublicBuilderProfile } from "@updatenight/types";
import {
	ownProfileTarget,
	personPagePath,
	personSheetOf,
	personTabOf,
	profileInput,
	suggestHandle,
} from "./person-page";

describe("suggestHandle", () => {
	it("makes a handle the server takes from a name", () => {
		expect(suggestHandle("Ada Lovelace")).toBe("ada-lovelace");
		expect(suggestHandle("  _Ada!! ")).toBe("ada");
		expect(suggestHandle("Grace_Hopper-1")).toBe("grace_hopper-1");
		expect(suggestHandle(`${"a".repeat(23)} b`)).toBe("a".repeat(23));
	});

	it("falls back when too little is left", () => {
		expect(suggestHandle("Jo")).toBe("builder");
		expect(suggestHandle("李")).toBe("builder");
	});
});

describe("person page state", () => {
	it("reads the tab, Projects by default", () => {
		expect(personTabOf("posts")).toBe("posts");
		expect(personTabOf("todos")).toBe("todos");
		expect(personTabOf(["replies", "posts"])).toBe("replies");
		expect(personTabOf("articles")).toBe("articles");
		expect(personTabOf("other")).toBe("projects");
		expect(personTabOf(undefined)).toBe("projects");
	});

	it("reads the sheet, none by default", () => {
		expect(personSheetOf("edit")).toBe("edit");
		expect(personSheetOf("import")).toBe("import");
		expect(personSheetOf("project")).toBe("project");
		expect(personSheetOf("settings")).toBeNull();
		expect(personSheetOf(null)).toBeNull();
	});

	it("writes the page path without the defaults", () => {
		expect(personPagePath("ada")).toBe("/people/ada");
		expect(personPagePath("ada", { tab: "projects" })).toBe("/people/ada");
		expect(personPagePath("ada", { sheet: "edit", tab: "posts" })).toBe(
			"/people/ada?tab=posts&sheet=edit"
		);
	});
});

describe("ownProfileTarget", () => {
	const none = new URLSearchParams();

	it("sends a visitor to sign in, then back", () => {
		expect(
			ownProfileTarget({
				from: "/portfolio",
				handle: null,
				search: none,
				signedIn: false,
			})
		).toBe("/login?redirect=%2Fportfolio");
	});

	it("sends a visitor back to the sheet they asked for", () => {
		expect(
			ownProfileTarget({
				from: "/portfolio",
				handle: null,
				search: new URLSearchParams("sheet=edit&x=//example.com"),
				signedIn: false,
			})
		).toBe("/login?redirect=%2Fportfolio%3Fsheet%3Dedit");
	});

	it("sends you to your own page with the tab and sheet asked for", () => {
		expect(
			ownProfileTarget({
				from: "/profile",
				handle: "ada",
				search: none,
				signedIn: true,
			})
		).toBe("/people/ada");
		expect(
			ownProfileTarget({
				from: "/profile",
				handle: "ada",
				search: new URLSearchParams("sheet=project&tab=nope&x=1"),
				signedIn: true,
			})
		).toBe("/people/ada?sheet=project");
	});

	it("keeps the Todos tab of the menu's link", () => {
		expect(
			ownProfileTarget({
				from: "/profile?tab=todos",
				handle: "ada",
				search: new URLSearchParams("tab=todos"),
				signedIn: true,
			})
		).toBe("/people/ada?tab=todos");
	});

	it("opens the Edit sheet on your page to be when you have no profile", () => {
		expect(
			ownProfileTarget({
				from: "/profile",
				handle: null,
				search: none,
				signedIn: true,
			})
		).toBe("/people/me?sheet=edit");
	});

	it("does not open the Edit sheet when the profile could not be read", () => {
		const target = (search: string) =>
			ownProfileTarget({
				from: "/profile",
				handle: undefined,
				search: new URLSearchParams(search),
				signedIn: true,
			});
		expect(target("")).toBe("/people/me");
		expect(target("tab=todos&sheet=edit")).toBe(
			"/people/me?tab=todos&sheet=edit"
		);
	});

	it("opens the import there when that was asked for", () => {
		expect(
			ownProfileTarget({
				from: "/profile",
				handle: null,
				search: new URLSearchParams("sheet=import"),
				signedIn: true,
			})
		).toBe("/people/me?sheet=import");
	});
});

describe("profileInput", () => {
	const profile: PublicBuilderProfile = {
		accountType: "builder",
		bio: "",
		displayName: "Ada",
		handle: "ada",
		headline: "",
		isPublic: false,
		location: "",
		openToWork: false,
		projectCount: 2,
		skills: ["rust"],
		websiteUrl: "",
	};

	it("keeps the saved fields and only changes what is asked", () => {
		expect(profileInput(profile, { isPublic: true })).toEqual({
			accountType: "builder",
			bio: "",
			displayName: "Ada",
			handle: "ada",
			headline: "",
			isPublic: true,
			location: "",
			mapPlace: "",
			onMap: false,
			openToWork: false,
			skills: ["rust"],
			websiteUrl: undefined,
		});
	});

	it("keeps a person on the world map when something else is saved", () => {
		const onMap = { ...profile, isPublic: true, mapPlace: "SG", onMap: true };
		expect(profileInput(onMap, { bio: "New words" })).toMatchObject({
			bio: "New words",
			mapPlace: "SG",
			onMap: true,
		});
	});
});
