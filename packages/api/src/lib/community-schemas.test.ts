import { describe, expect, it } from "bun:test";
import {
	COMMUNITY_MAX_SKILLS,
	COMMUNITY_MAX_TAGS,
	COMMUNITY_TAG_LENGTH,
} from "@updatenight/types/community-limits";
import {
	adminEventPatchSchema,
	eventInputSchema,
	postInputSchema,
	projectInputSchema,
	publicProfileInputSchema,
	talentQuerySchema,
} from "./community-schemas.ts";

describe("community input schemas", () => {
	it("normalizes public handles and skills", () => {
		const result = publicProfileInputSchema.parse({
			accountType: "builder",
			displayName: " Ada Lovelace ",
			handle: " Ada_Lovelace ",
			skills: ["TypeScript", "typescript", "React"],
		});

		expect(result.handle).toBe("ada_lovelace");
		expect(result.displayName).toBe("Ada Lovelace");
		expect(result.skills).toEqual(["typescript", "react"]);
	});

	it("puts a public profile on the map only with the switch on and a listed place", () => {
		const base = { accountType: "builder", displayName: "Ada", handle: "ada" };
		const off = { mapPlace: "", onMap: false };

		// Neither a typed location nor a place alone is a yes.
		expect(
			publicProfileInputSchema.parse({
				...base,
				location: "Singapore",
				mapPlace: "sg",
			})
		).toMatchObject(off);
		expect(
			publicProfileInputSchema.parse({ ...base, mapPlace: "sg", onMap: true })
		).toMatchObject({ mapPlace: "sg", onMap: true });
		expect(
			publicProfileInputSchema.parse({
				...base,
				isPublic: false,
				mapPlace: "sg",
				onMap: true,
			})
		).toMatchObject(off);
		for (const mapPlace of ["", "Singapore", "1.3521,103.8198"]) {
			expect(
				publicProfileInputSchema.safeParse({ ...base, mapPlace, onMap: true })
					.success
			).toBe(false);
		}
	});

	it("takes as many tags and skills, and as long, as the forms say", () => {
		const words = (count: number) =>
			Array.from({ length: count }, (_, index) => `word ${index}`);
		const long = (length: number) => ["a".repeat(length)];
		const project = (tags: string[]) =>
			projectInputSchema.safeParse({
				category: "Developer tools",
				description: "A small example project.",
				tagline: "A tool for building faster.",
				tags,
				title: "Build Kit",
				type: "tool",
			}).success;
		const profile = (skills: string[]) =>
			publicProfileInputSchema.safeParse({
				accountType: "builder",
				displayName: "Ada",
				handle: "ada",
				skills,
			}).success;

		expect(project(words(COMMUNITY_MAX_TAGS))).toBe(true);
		expect(project(words(COMMUNITY_MAX_TAGS + 1))).toBe(false);
		expect(profile(words(COMMUNITY_MAX_SKILLS))).toBe(true);
		expect(profile(words(COMMUNITY_MAX_SKILLS + 1))).toBe(false);
		for (const takes of [project, profile]) {
			expect(takes(long(COMMUNITY_TAG_LENGTH))).toBe(true);
			expect(takes(long(COMMUNITY_TAG_LENGTH + 1))).toBe(false);
		}
	});

	it("rejects project URLs with unsupported protocols or embedded credentials", () => {
		const base = {
			category: "Developer tools",
			description: "A small example project.",
			tagline: "A tool for building faster.",
			title: "Build Kit",
			type: "tool",
		};

		expect(
			projectInputSchema.safeParse({ ...base, demoUrl: "javascript:alert(1)" })
				.success
		).toBe(false);
		expect(
			projectInputSchema.safeParse({
				...base,
				demoUrl: "https://user:secret@example.com",
			}).success
		).toBe(false);
	});

	it("rejects posts that exceed the public feed limit", () => {
		const result = postInputSchema.safeParse({
			body: "x".repeat(2001),
			type: "discussion",
		});

		expect(result.success).toBe(false);
	});

	it("requires valid timing and a location for in-person events", () => {
		const event = {
			description: "Build an app in a weekend.",
			endsAt: "2026-10-10T16:00:00.000Z",
			mode: "in-person",
			startsAt: "2026-10-10T10:00:00.000Z",
			title: "Weekend hackathon",
			type: "hackathon",
		};

		expect(eventInputSchema.safeParse(event).success).toBe(false);
		expect(
			eventInputSchema.safeParse({
				...event,
				location: "Singapore",
				startsAt: "2026-10-10T16:00:00.000Z",
			}).success
		).toBe(false);
	});

	it("accepts only reversible event status changes and non-empty admin patches", () => {
		expect(adminEventPatchSchema.safeParse({}).success).toBe(false);
		expect(adminEventPatchSchema.safeParse({ status: "draft" }).success).toBe(
			false
		);
		expect(
			adminEventPatchSchema.safeParse({
				registrationUrl: "",
				status: "cancelled",
			}).success
		).toBe(true);
		expect(
			adminEventPatchSchema.safeParse({ organizerId: "another-user" }).success
		).toBe(false);
	});

	it("adds nothing to an admin patch that the patch does not name", () => {
		for (const patch of [
			{ status: "cancelled" },
			{ title: "A new title" },
			{ location: "", prize: "", tags: [] },
		]) {
			expect(adminEventPatchSchema.parse(patch)).toEqual(patch);
		}
	});

	it("parses open-to-work filters instead of treating the word false as true", () => {
		expect(talentQuerySchema.parse({ openToWork: "true" }).openToWork).toBe(
			true
		);
		expect(talentQuerySchema.parse({ openToWork: "false" }).openToWork).toBe(
			false
		);
	});
});
