import "./stand-in.ts";
import { assert, choice, test } from "@anomaly/tear/mbt";
import type { FollowTarget } from "../src/lib/follows.ts";
import { type MemoryDb, memoryHost } from "./memory-db.ts";

/** The public counters: views of posts, shares of listings and follows. */
const { recordContentView } = await import("../src/lib/content-views.ts");
const { recordShareEvent } = await import("../src/lib/share-events.ts");
const { followTarget, unfollowTarget } = await import("../src/lib/follows.ts");

const POST = "c00000000000000000000001";
const ENTRY = "e00000000000000000000001";
const VISITORS = ["ada", "ben"];
const NOW = new Date("2026-01-05T12:00:00Z");

const PERSON: FollowTarget = {
	brandId: null,
	key: "cleo",
	kind: "person",
	name: "Cleo",
	orgId: null,
	ownerUserId: "cleo",
	targetId: "cleo",
};

type Act =
	| { network: "copy" | "x"; op: "share"; who: string }
	| { op: "follow" | "unfollow" | "view"; who: string };

interface Snap {
	followDays: { follows: number; unfollows: number }[];
	followers: string[];
	shares: { networks: Record<string, number>; total: number } | null;
	unique: number;
	viewed: number;
	views: number;
}

function seed(db: MemoryDb): void {
	db.rows("CommunityPost").push({
		_id: POST,
		authorId: "cleo",
		deletedAt: null,
		ownerPublic: true,
		status: "published",
		uniqueViewCount: 0,
		viewCount: 0,
	});
	db.rows("Entry").push({
		_id: ENTRY,
		kind: "tool",
		slug: "a-tool",
		status: "published",
	});
}

async function run(action: Act): Promise<unknown> {
	switch (action.op) {
		case "view":
			return await recordContentView("post", POST, action.who);
		case "share":
			return await recordShareEvent(
				{ kind: "tool", network: action.network, slug: "a-tool" },
				action.who,
				NOW
			);
		case "follow":
			return await followTarget(PERSON, action.who, NOW);
		default:
			return await unfollowTarget(PERSON, action.who, NOW);
	}
}

// The services build their indexes once per process: before the first trial.
{
	const { MemoryDb, putDb } = await import("./memory-db.ts");
	seed(putDb(new MemoryDb(false)));
	await run({ op: "view", who: "warm-up" });
	await run({ network: "x", op: "share", who: "warm-up" });
}

const counts = memoryHost<Act, Snap>({
	act: run,
	observe: (db) => {
		const post = db.rows("CommunityPost")[0];
		const shares = db.rows("share_counts")[0];
		return {
			followDays: db.rows("FollowDay").map((row) => ({
				follows: Number(row.follows ?? 0),
				unfollows: Number(row.unfollows ?? 0),
			})),
			followers: db.rows("Follow").map((row) => String(row.followerId)),
			shares: shares
				? {
						networks: shares.networks as Record<string, number>,
						total: Number(shares.total),
					}
				: null,
			unique: Number(post?.uniqueViewCount),
			viewed: db.rows("ContentView").length,
			views: Number(post?.viewCount),
		};
	},
	seed: (db, bug) => {
		db.ignoreUnique = bug === "no-unique-index";
		seed(db);
	},
});

interface State {
	/** Who has opened the post so far. */
	seen: string[];
	shared: number;
}

const sum = (values: number[]) => values.reduce((all, one) => all + one, 0);

export default test<Act, State, { counts: typeof counts }>({
	act: (w, action) => {
		w.hosts.counts.send(action);
	},
	bug: "no-unique-index",
	check: (w) => {
		const now = w.snapshots.counts;
		assert(
			now.views === w.state.seen.length,
			"repeat views of a visitor count once"
		);
		assert(now.viewed === now.views, "the view count is the stored views");
		assert(now.unique === w.state.seen.length, "one unique view per visitor");
		assert(
			(now.shares?.total ?? 0) === w.state.shared,
			"every share is counted once"
		);
		assert(
			sum(Object.values(now.shares?.networks ?? {})) === w.state.shared,
			"the networks add up to the total"
		);
		assert(
			new Set(now.followers).size === now.followers.length,
			"one follow per person"
		);
		assert(now.followDays.length <= 1, "one row per day");
		assert(
			sum(now.followDays.map((day) => day.follows - day.unfollows)) ===
				now.followers.length,
			"the follow chart ends at the number of followers"
		);
	},
	choices: () =>
		VISITORS.flatMap((who) => [
			choice<Act>({ op: "view", who }, 2),
			choice<Act>({ network: "x", op: "share", who }),
			choice<Act>({ network: "copy", op: "share", who }),
			choice<Act>({ op: "follow", who }, 2),
			choice<Act>({ op: "unfollow", who }),
		]),
	concurrency: 2,
	hosts: { counts },
	id: "counts",
	maxSteps: 8,
	reply: (w, sent, reply) => {
		const { op, who } = sent.action;
		if (op === "view") {
			assert(reply === "counted", "a view is counted");
			if (!w.state.seen.includes(who)) {
				w.state.seen.push(who);
			}
		}
		if (op === "share") {
			assert(reply === true, "a share is counted");
			w.state.shared += 1;
		}
	},
	state: () => ({ seen: [], shared: 0 }),
});
