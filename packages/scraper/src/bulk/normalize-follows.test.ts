import { describe, expect, test } from "bun:test";
import {
	normalizeFollows,
	parseFollowLog,
	undoNormalizeFollows,
} from "./normalize-follows.ts";

interface Row {
	_id: string;
	createdAt?: Date;
	dailySince?: Date;
	followerId: string;
	targetId: string;
	targetKind: string;
}

type Filter = Partial<Record<keyof Row, unknown>>;

interface Change {
	$set?: Partial<Row>;
	$setOnInsert?: Partial<Row>;
	$unset?: { dailySince: 1 };
}

const isAbsent = (wanted: unknown) =>
	typeof wanted === "object" && wanted !== null && "$exists" in wanted;

/** The follows with their unique index: one per person, kind and target. */
function followStore(rows: Row[]) {
	const fits = (row: Row, filter: Filter) =>
		Object.entries(filter).every(([key, wanted]) => {
			const value = row[key as keyof Row];
			return isAbsent(wanted)
				? value === undefined
				: String(value) === String(wanted);
		});
	const first = (filter: Filter) => rows.find((row) => fits(row, filter));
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
	const isDouble = (next: Row) =>
		rows.some(
			(row) =>
				row._id !== next._id &&
				row.followerId === next.followerId &&
				row.targetKind === next.targetKind &&
				row.targetId === next.targetId
		);
	const refuse = () =>
		Promise.reject(Object.assign(new Error("duplicate"), { code: 11_000 }));
	return {
		deleteOne: (filter: Filter) => {
			const row = first(filter);
			if (row) {
				rows.splice(rows.indexOf(row), 1);
			}
			return Promise.resolve();
		},
		exists: (filter: Filter) => Promise.resolve(first(filter) ?? null),
		find: () => query,
		findOne: (filter: Filter) => ({
			lean: () => Promise.resolve(first(filter) ?? null),
		}),
		rows,
		updateOne: (
			filter: Filter,
			{ $set, $setOnInsert, $unset }: Change,
			{ upsert = false }: { upsert?: boolean }
		) => {
			const row = first(filter);
			if (!row) {
				const made = { ...filter, ...$setOnInsert } as Row;
				if (upsert && isDouble(made)) {
					return refuse();
				}
				if (upsert) {
					rows.push(made);
				}
				return Promise.resolve({
					matchedCount: 0,
					upsertedCount: upsert ? 1 : 0,
				});
			}
			if (isDouble({ ...row, ...$set })) {
				return refuse();
			}
			Object.assign(row, $set);
			if ($unset) {
				row.dailySince = undefined;
			}
			return Promise.resolve({ matchedCount: 1, upsertedCount: 0 });
		},
	};
}

const DAILY = new Date("2026-12-01T00:00:00.000Z");
const LATER = new Date("2026-12-20T00:00:00.000Z");
const FIRST = new Date("2026-10-01T08:30:00.000Z");
const SECOND = new Date("2026-11-02T09:45:00.000Z");

const tagFollow = (
	_id: string,
	followerId: string,
	targetId: string,
	more: Partial<Row> = {}
): Row => ({
	_id,
	createdAt: FIRST,
	followerId,
	targetId,
	targetKind: "tag",
	...more,
});

const setup = (more: Row[] = []) => {
	const lines: string[] = [];
	const Follow = followStore([
		tagFollow("1", "ada", "agents"),
		tagFollow("2", "bob", "agents", { createdAt: SECOND, dailySince: DAILY }),
		tagFollow("3", "bob", "ai-agents"),
		tagFollow("4", "ada", "agents", { targetKind: "person" }),
		...more,
	]);
	const log = (line: string) => {
		lines.push(line);
	};
	/** The follows in the order of their ids: one made again comes last. */
	const follows = () =>
		structuredClone(Follow.rows).toSorted((a, b) => a._id.localeCompare(b._id));
	/** Writes the merge and gives what it printed. */
	const merge = async () => {
		await normalizeFollows({ Follow, log }, true);
		return lines.splice(0).join("\n");
	};
	const undo = (text: string, write = true) =>
		undoNormalizeFollows({ Follow, log }, text, write);
	return { Follow, follows, lines, log, merge, undo };
};

describe("normalizeFollows", () => {
	test("only counts without write", async () => {
		const { Follow, follows, lines, log } = setup();
		const before = follows();
		expect(await normalizeFollows({ Follow, log })).toBe(2);
		expect(follows()).toEqual(before);
		expect(lines).toEqual([
			"normalize-tags: 2 of 3 tag follows have an old spelling",
		]);
	});

	test("moves a follow, and keeps one of two with its summary", async () => {
		const { Follow, follows, log } = setup();
		await normalizeFollows({ Follow, log }, true);
		expect(follows()).toEqual([
			tagFollow("1", "ada", "ai-agents"),
			tagFollow("3", "bob", "ai-agents", { dailySince: DAILY }),
			tagFollow("4", "ada", "agents", { targetKind: "person" }),
		]);
		expect(await normalizeFollows({ Follow, log }, true)).toBe(0);
	});

	test("prints each follow as it was before", async () => {
		const { merge } = setup();
		expect(parseFollowLog(`start\n${await merge()}\r\nend`)).toEqual([
			{
				createdAt: SECOND.toISOString(),
				dailySince: DAILY.toISOString(),
				done: "joined",
				follower: "bob",
				from: "agents",
				gaveDaily: true,
				id: "2",
				to: "ai-agents",
			},
			{
				createdAt: FIRST.toISOString(),
				done: "moved",
				follower: "ada",
				from: "agents",
				id: "1",
				to: "ai-agents",
			},
		]);
	});

	test("prints nothing for a follow that ended in the meantime", async () => {
		const { Follow, follows, lines, log } = setup();
		const { updateOne } = Follow;
		Follow.updateOne = (...args) => {
			const gone = Follow.rows.findIndex((row) => row._id === "1");
			if (gone >= 0) {
				Follow.rows.splice(gone, 1);
			}
			return updateOne(...args);
		};
		await normalizeFollows({ Follow, log }, true);
		expect(parseFollowLog(lines.join("\n")).map(({ id }) => id)).toEqual(["2"]);
		expect(follows().map(({ _id }) => _id)).toEqual(["3", "4"]);
	});
});

describe("undoNormalizeFollows", () => {
	test("gives every person back what they had, and only counts at first", async () => {
		const { follows, lines, merge, undo } = setup();
		const before = follows();
		const text = await merge();
		const merged = follows();

		expect(await undo(text, false)).toEqual({ found: 2, undone: 0 });
		expect(follows()).toEqual(merged);
		expect(lines).toEqual([
			"normalize-tags: dry run, nothing written; --write would give back 2 follows",
		]);

		expect(await undo(text)).toEqual({ found: 2, undone: 2 });
		expect(follows()).toEqual(before);
		// A second run finds them back already.
		expect(await undo(text)).toEqual({ found: 2, undone: 0 });
		expect(follows()).toEqual(before);
	});

	test("two old spellings of one person come back as two", async () => {
		const { follows, merge, undo } = setup([
			tagFollow("5", "cy", "agents"),
			tagFollow("6", "cy", "ai-agent", { dailySince: DAILY }),
		]);
		const before = follows();
		const text = await merge();
		expect(follows().filter((row) => row.followerId === "cy")).toEqual([
			tagFollow("5", "cy", "ai-agents", { dailySince: DAILY }),
		]);
		expect(await undo(text)).toEqual({ found: 4, undone: 4 });
		expect(follows()).toEqual(before);
	});

	test("leaves a new follow of the main form, and its daily summary", async () => {
		const { Follow, follows, merge, undo } = setup();
		const text = await merge();
		const fresh = [
			tagFollow("8", "ada", "ai-agents", { createdAt: LATER }),
			tagFollow("9", "bob", "ai-agents", {
				createdAt: LATER,
				dailySince: LATER,
			}),
		];
		// Both unfollowed the merged topic and followed it again.
		await Follow.deleteOne({ _id: "1" });
		await Follow.deleteOne({ _id: "3" });
		Follow.rows.push(...structuredClone(fresh));
		expect(await undo(text)).toEqual({ found: 2, undone: 2 });
		expect(follows()).toEqual([
			tagFollow("1", "ada", "agents"),
			tagFollow("2", "bob", "agents", { createdAt: SECOND, dailySince: DAILY }),
			tagFollow("4", "ada", "agents", { targetKind: "person" }),
			...fresh,
		]);
	});

	test("gives nothing to who stopped following since", async () => {
		const { Follow, follows, merge, undo } = setup();
		const text = await merge();
		await Follow.deleteOne({ _id: "1" });
		await Follow.deleteOne({ _id: "3" });
		expect(await undo(text)).toEqual({ found: 2, undone: 0 });
		expect(follows().map(({ _id }) => _id)).toEqual(["4"]);
	});
});
