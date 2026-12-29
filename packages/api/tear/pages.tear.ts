import "./stand-in.ts";
import { assert, choice, test } from "@anomaly/tear/mbt";
import { POST_DRAFT_MAX_COUNT } from "@updatenight/types";
import { appWithViewer, jsonInit } from "../test-fixtures/test-app.ts";
import { type MemoryDb, memoryHost } from "./memory-db.ts";

/**
 * Two more private lists of a member: the pages saved from the browser
 * extension (POST /me/library/items) and the drafts of posts.
 */
const { meLibrary } = await import("../src/routes/me-library.ts");
const { deletePostDraft, savePostDraft } = await import(
	"../src/lib/community-drafts.ts"
);

const ADA = "a0000000000000000000000a";
const app = appWithViewer("/me", meLibrary, () => ({
	email: "ada@example.test",
	id: ADA,
	role: "user",
}));

const PAGE = "https://example.test/tool";
const SHARED = "https://example.test/tool?ref=feed";
const OTHER = "https://example.test/other";

type PageAct =
	| { canonicalUrl: string | null; op: "save"; url: string }
	| { id: string; op: "delete" };

interface Page {
	id: string;
	keys: string[];
}

const pages = memoryHost<PageAct, Page[]>({
	act: async (action) => {
		const answer =
			action.op === "delete"
				? await app.request(`/me/library/items/${action.id}`, {
						method: "DELETE",
					})
				: await app.request(
						"/me/library/items",
						jsonInit("POST", {
							canonicalUrl: action.canonicalUrl,
							entryId: null,
							folderId: null,
							note: "",
							source: "popup",
							tags: [],
							title: "A tool",
							type: "article",
							url: action.url,
						})
					);
		return answer.status;
	},
	observe: (db: MemoryDb) =>
		db.rows("LibraryItem").map((row) => ({
			id: String(row._id),
			keys: [
				...new Set([row.urlKey, row.canonicalKey].filter(Boolean).map(String)),
			],
		})),
	seed: (db, bug) => {
		db.ignoreUnique = bug === "no-unique-index";
	},
});

export const savedPages = test<PageAct, undefined, { pages: typeof pages }>({
	act: (w, action) => {
		w.hosts.pages.send(action);
	},
	bug: "no-unique-index",
	check: (w) => {
		const keys = w.snapshots.pages.flatMap((page) => page.keys);
		assert(new Set(keys).size === keys.length, "one item per page");
	},
	choices: (w) => [
		choice<PageAct>({ canonicalUrl: null, op: "save", url: PAGE }, 2),
		choice<PageAct>({ canonicalUrl: PAGE, op: "save", url: SHARED }, 2),
		choice<PageAct>({ canonicalUrl: null, op: "save", url: OTHER }),
		...w.snapshots.pages.map(({ id }) => choice<PageAct>({ id, op: "delete" })),
	],
	concurrency: 2,
	hosts: { pages },
	id: "saved-pages",
	maxSteps: 6,
	reply: (_w, sent, reply) => {
		const fine = sent.action.op === "save" ? [200, 201] : [200, 404];
		assert(
			fine.includes(Number(reply)),
			"a save or delete answers",
			`${reply}`
		);
	},
});

interface DraftAct {
	key: string;
	op: "delete" | "save";
}

// Room for two more drafts, and three that want in.
const OLD_DRAFTS = POST_DRAFT_MAX_COUNT - 2;

const drafts = memoryHost<DraftAct, string[]>({
	act: async ({ key, op }) => {
		if (op === "delete") {
			await deletePostDraft(ADA, key);
			return "deleted";
		}
		const saved = await savePostDraft(ADA, key, {
			markdown: "Later",
			photos: [],
			projectId: null,
			type: "discussion",
		});
		return saved ? "saved" : "full";
	},
	observe: (db: MemoryDb) =>
		db
			.rows("PostDraft")
			.map((row) => String(row.key))
			.sort(),
	seed: (db, bug) => {
		db.undercount = bug === "count-misses-one" ? 1 : 0;
		for (let n = 0; n < OLD_DRAFTS; n += 1) {
			db.rows("PostDraft").push({
				_id: db.newId(),
				key: `old-${n}`,
				markdown: "Old",
				photos: [],
				savedAt: new Date(n),
				type: "discussion",
				userId: ADA,
			});
		}
	},
});

export const postDrafts = test<DraftAct, undefined, { drafts: typeof drafts }>({
	act: (w, action) => {
		w.hosts.drafts.send(action);
	},
	bug: "count-misses-one",
	check: (w) => {
		const keys = w.snapshots.drafts;
		assert(new Set(keys).size === keys.length, "one draft per key");
		assert(
			keys.length <= POST_DRAFT_MAX_COUNT,
			"no more drafts than the list shows"
		);
	},
	choices: () =>
		["new-1", "new-2", "new-3"].flatMap((key) => [
			choice<DraftAct>({ key, op: "save" }, 2),
			choice<DraftAct>({ key, op: "delete" }),
		]),
	concurrency: 2,
	hosts: { drafts },
	id: "post-drafts",
	maxSteps: 6,
});
