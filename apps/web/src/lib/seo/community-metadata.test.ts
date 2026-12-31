import { describe, expect, test } from "bun:test";
import { NO_INDEX } from "../site";
import {
	communityListMetadata,
	eventMetadata,
	projectMetadata,
} from "./community-metadata";
import { NOINDEX_FOLLOW } from "./metadata";

const STACKS = {
	description: "The tools builders use.",
	path: "/stacks",
	title: "Stacks",
};

const PROJECT = {
	description: "Reads your commits and writes the changelog.",
	id: "6750aa11bb22cc33dd44ee66",
	owner: { handle: "mei", id: "1", name: "Mei Tan" },
	tagline: "Changelogs that write themselves",
	title: "Patchnote",
};

describe("community pages share as themselves", () => {
	test("an open list has its own address, title and canonical", () => {
		const data = communityListMetadata(STACKS, {}, undefined);
		expect(data.alternates?.canonical).toBe("/stacks");
		expect(data.openGraph).toMatchObject({
			description: STACKS.description,
			title: "Stacks",
			url: "/stacks",
		});
		expect(data.robots).toEqual({ index: true, follow: true });
	});

	test("a closed list stays out of the index and keeps its own card", () => {
		const data = communityListMetadata(STACKS, {}, NO_INDEX);
		expect(data.robots).toEqual(NO_INDEX);
		expect(data.openGraph?.url).toBe("/stacks");
	});

	test("filtered, older and later pages are not indexed", () => {
		const older = communityListMetadata(
			STACKS,
			{ before: "2026-01-01T00:00:00.000Z" },
			undefined
		);
		expect(older.robots).toEqual(NOINDEX_FOLLOW);
		expect(older.alternates?.canonical).toBe("/stacks");
		const second = communityListMetadata(STACKS, { page: "2" }, undefined);
		expect(second.robots).toEqual(NOINDEX_FOLLOW);
	});

	test("a project has its tagline and its own share card", () => {
		const data = projectMetadata(PROJECT, true);
		expect(data.alternates?.canonical).toBe(`/projects/${PROJECT.id}`);
		expect(data.description).toBe(PROJECT.tagline);
		expect(data.twitter?.images).toEqual([`/og/project/${PROJECT.id}`]);
		expect(projectMetadata({ ...PROJECT, tagline: " " }, true)).toMatchObject({
			description: PROJECT.description,
		});
		expect(projectMetadata(PROJECT, false).robots).toEqual(NO_INDEX);
	});

	test("an event has its own text and address", () => {
		const event = { description: "Build a CLI.", id: "e1", title: "CLI week" };
		const data = eventMetadata(event, true);
		expect(data.openGraph).toMatchObject({
			description: "Build a CLI.",
			title: "CLI week",
			url: "/events/e1",
		});
		expect(eventMetadata(event, false).robots).toEqual(NO_INDEX);
	});
});
