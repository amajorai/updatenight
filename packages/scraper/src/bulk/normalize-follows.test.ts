import { describe, expect, test } from "bun:test";
import { normalizeFollows } from "./normalize-follows.ts";

interface Row {
	_id: string;
	dailySince?: Date;
	followerId: string;
	targetId: string;
	targetKind: string;
}

/** The follows with their unique index: one per person, kind and target. */
function followStore(rows: Row[]) {
	const query = {
		lean: () =>
			Promise.resolve(
				rows
					.filter((row) => row.targetKind === "tag")
					.map((row) => ({ ...row }))
			),
		select: () => query,
		sort: () => query,
	};
	const sameFollow = (a: Row, b: Row) =>
		a._id !== b._id &&
		a.followerId === b.followerId &&
		a.targetKind === b.targetKind &&
		a.targetId === b.targetId;
	return {
		deleteOne: ({ _id }: { _id: string }) => {
			rows.splice(
				rows.findIndex((row) => row._id === _id),
				1
			);
			return Promise.resolve();
		},
		find: () => query,
		rows,
		updateOne: (
			filter: Partial<Omit<Row, "dailySince">>,
			{ $set }: { $set: Partial<Row> }
		) => {
			const row = rows.find((each) =>
				filter._id
					? each._id === filter._id
					: each.followerId === filter.followerId &&
						each.targetId === filter.targetId &&
						!each.dailySince
			);
			if (row) {
				const next = { ...row, ...$set };
				if (rows.some((other) => sameFollow(other, next))) {
					return Promise.reject(
						Object.assign(new Error("duplicate"), { code: 11_000 })
					);
				}
				Object.assign(row, $set);
			}
			return Promise.resolve();
		},
	};
}

const DAILY = new Date("2026-12-01T00:00:00.000Z");

const setup = () => {
	const lines: string[] = [];
	const Follow = followStore([
		{ _id: "1", followerId: "ada", targetId: "agents", targetKind: "tag" },
		{
			_id: "2",
			dailySince: DAILY,
			followerId: "bob",
			targetId: "agents",
			targetKind: "tag",
		},
		{ _id: "3", followerId: "bob", targetId: "ai-agents", targetKind: "tag" },
		{ _id: "4", followerId: "ada", targetId: "agents", targetKind: "person" },
	]);
	return { Follow, lines, log: (line: string) => lines.push(line) };
};

describe("normalizeFollows", () => {
	test("only counts without write", async () => {
		const { Follow, lines, log } = setup();
		expect(await normalizeFollows({ Follow, log })).toBe(2);
		expect(Follow.rows.map((row) => row.targetId)).toEqual([
			"agents",
			"agents",
			"ai-agents",
			"agents",
		]);
		expect(lines).toEqual([
			"normalize-tags: 2 of 3 tag follows have an old spelling",
		]);
	});

	test("moves a follow, and keeps one of two with its summary", async () => {
		const { Follow, log } = setup();
		await normalizeFollows({ Follow, log }, true);
		expect(Follow.rows).toEqual([
			{ _id: "1", followerId: "ada", targetId: "ai-agents", targetKind: "tag" },
			{
				_id: "3",
				dailySince: DAILY,
				followerId: "bob",
				targetId: "ai-agents",
				targetKind: "tag",
			},
			{ _id: "4", followerId: "ada", targetId: "agents", targetKind: "person" },
		]);
		expect(await normalizeFollows({ Follow, log }, true)).toBe(0);
	});
});
