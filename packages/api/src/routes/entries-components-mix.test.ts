import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

type Row = Record<string, unknown>;

// The rows the stubbed database holds, and what the route asked it.
let components: Row[] = [];
let libraries: Row[] = [];
let makers: Row[] = [];
let mixOrder: string[] = [];
let pipelines: Record<string, unknown>[][] = [];
let finds: Row[] = [];

function findRows(filter: Row): Row[] {
	if ("categorySponsorUntil" in filter) {
		return [];
	}
	finds.push(filter);
	if (filter.kind === "component-library") {
		return libraries;
	}
	const ids = (filter._id as { $in?: unknown[] } | undefined)?.$in;
	return ids ? components.filter((row) => ids.includes(row._id)) : components;
}

mock.module("@updatenight/db", () => ({
	Brand: { find: mock(() => fakeQuery(() => makers, {})) },
	Entry: {
		aggregate: mock((pipeline: Record<string, unknown>[]) => {
			pipelines.push(pipeline);
			return mixOrder.map((_id) => ({ _id }));
		}),
		countDocuments: mock(() => components.length),
		distinct: mock(() => []),
		find: mock((filter: Row) => fakeQuery(() => findRows(filter), {})),
	},
}));

const { entries } = await import("./entries.ts");

interface ListAnswer {
	items: Array<{ _id: string; library?: Row; name: string }>;
	total: number;
}

async function list(query: string): Promise<ListAnswer> {
	const response = await entries.request(`/?${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as ListAnswer;
}

const component = (id: string, library: string): Row => ({
	_id: id,
	kind: "component",
	name: `Component ${id}`,
	componentLibrarySlug: library,
});

beforeEach(() => {
	components = [
		component("a", "magic-ui"),
		component("b", "magic-ui"),
		component("c", "kinetics"),
	];
	libraries = [
		{ _id: "l1", name: "Magic UI", slug: "magic-ui", brandId: "m1" },
		{ _id: "l2", name: "Kinetics", slug: "kinetics" },
	];
	makers = [{ _id: "m1", logo: "https://cdn.example.com/magic.png" }];
	mixOrder = ["c", "a", "b"];
	pipelines = [];
	finds = [];
});

describe("the mixed list of single components", () => {
	it("answers the components in the order of the mix", async () => {
		const answer = await list("kind=component&sort=mix&limit=48");
		expect(answer.items.map((item) => item._id)).toEqual(["c", "a", "b"]);
		expect(answer.total).toBe(3);
		expect(pipelines).toHaveLength(1);
		expect(pipelines[0]?.[0]).toEqual({
			$match: {
				status: "published",
				kind: "component",
				componentLibrarySlug: { $nin: [null, ""] },
				componentSlug: { $nin: [null, ""] },
			},
		});
	});

	it("leaves out a component that went away after the order was read", async () => {
		mixOrder = ["c", "gone", "a"];
		const answer = await list("kind=component&sort=mix");
		expect(answer.items.map((item) => item._id)).toEqual(["c", "a"]);
	});

	it("keeps newest first for every other list", async () => {
		await list("kind=component");
		await list("kind=tool&sort=mix");
		await list("sort=mix");
		expect(pipelines).toHaveLength(0);
	});
});

describe("the library of a single component in a list", () => {
	it("names the library and its maker's logo across libraries", async () => {
		const answer = await list("kind=component");
		expect(answer.items.map((item) => item.library)).toEqual([
			{
				name: "Magic UI",
				slug: "magic-ui",
				logo: "https://cdn.example.com/magic.png",
			},
			{
				name: "Magic UI",
				slug: "magic-ui",
				logo: "https://cdn.example.com/magic.png",
			},
			{ name: "Kinetics", slug: "kinetics" },
		]);
		expect(finds).toContainEqual({
			kind: "component-library",
			status: "published",
			slug: { $in: ["magic-ui", "kinetics"] },
		});
	});

	it("names the library's own logo when its maker has none", async () => {
		libraries = [
			{
				_id: "l1",
				name: "Magic UI",
				slug: "magic-ui",
				brandId: "m1",
				logo: "https://cdn.example.com/own-magic.png",
			},
			{
				_id: "l2",
				name: "Kinetics",
				slug: "kinetics",
				logo: "https://cdn.example.com/kinetics.png",
			},
		];
		const answer = await list("kind=component");
		expect(answer.items.map((item) => item.library?.logo)).toEqual([
			"https://cdn.example.com/magic.png",
			"https://cdn.example.com/magic.png",
			"https://cdn.example.com/kinetics.png",
		]);
	});

	it("answers a component without one when its library is not published", async () => {
		libraries = libraries.filter((library) => library.slug !== "kinetics");
		const answer = await list("kind=component");
		expect(answer.items[2]?.library).toBeUndefined();
	});

	it("does not look libraries up inside one library", async () => {
		const answer = await list("kind=component&library=magic-ui");
		expect(answer.items.every((item) => item.library === undefined)).toBe(true);
		expect(finds.some((filter) => filter.kind === "component-library")).toBe(
			false
		);
	});
});
