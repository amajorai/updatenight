import { describe, expect, test } from "bun:test";
import type { CommunityPost, ThreadReply } from "@updatenight/types";
import {
	answersOffset,
	type GonePosts,
	groupTotal,
	groupWithoutSent,
	keptAnswers,
	postsAbove,
	replyingToOf,
	replyShown,
	sentInto,
	shownGroup,
} from "./thread-groups";

function post(id: string, replyToId = "r"): CommunityPost {
	return {
		author: { handle: `h-${id}`, name: id },
		body: id,
		createdAt: "2026-12-11T00:00:00.000Z",
		id,
		likeCount: 0,
		liked: false,
		replyCount: 0,
		replyToId,
		rootId: "root",
		tags: [],
		target: null,
		type: "reply",
	};
}

function reply(preview: string[], moreReplies: number): ThreadReply {
	return {
		moreReplies,
		post: post("r", "root"),
		preview: preview.map((id) => post(id)),
	};
}

const ids = (posts: CommunityPost[]) => posts.map((one) => one.id);

describe("a group of answers", () => {
	test("shows the first two, then counts the rest", () => {
		const group = shownGroup({
			extra: [],
			open: false,
			reply: reply(["a", "b"], 3),
			sent: [],
			total: 5,
		});
		expect(ids(group.answers)).toEqual(["a", "b"]);
		expect(group.left).toBe(3);
		expect(group.canHide).toBe(false);
	});

	test("opened in full, it can fold again", () => {
		const group = shownGroup({
			extra: [post("c"), post("d")],
			open: true,
			reply: reply(["a", "b"], 2),
			sent: [],
			total: 4,
		});
		expect(ids(group.answers)).toEqual(["a", "b", "c", "d"]);
		expect(group.left).toBe(0);
		expect(group.canHide).toBe(true);
	});

	test("folded again, it shows the first two and the rest to open", () => {
		const group = shownGroup({
			extra: [post("c")],
			open: false,
			reply: reply(["a", "b"], 1),
			sent: [],
			total: 3,
		});
		expect(ids(group.answers)).toEqual(["a", "b"]);
		expect(group.left).toBe(1);
	});

	test("the viewer's new answers join the end, once", () => {
		const sent = [post("n1", "b"), post("n2", "n1"), post("x", "elsewhere")];
		const group = shownGroup({
			extra: [],
			open: false,
			reply: reply(["a", "b"], 0),
			sent,
			total: 2,
		});
		expect(ids(group.answers)).toEqual(["a", "b", "n1", "n2"]);
		expect(ids(sentInto("r", [post("n1", "b")], sent))).toEqual(["n2"]);
	});
});

describe("answers the viewer sent before the page was read", () => {
	const none: GonePosts = new Map();
	const sent = [post("n1", "a"), post("n2", "n1"), post("x", "elsewhere")];

	test("count once: the group shows them itself", () => {
		const read = groupWithoutSent(reply(["a", "b"], 3), sent, none);
		expect(read.moreReplies).toBe(1);
		const group = shownGroup({
			extra: [],
			open: false,
			reply: read,
			sent,
			total: read.preview.length + read.moreReplies,
		});
		expect(ids(group.answers)).toEqual(["a", "b", "n1", "n2"]);
		expect(group.left).toBe(1);
	});

	test("one among the first answers, or deleted, takes nothing off", () => {
		const shown = reply(["n1", "b"], 2);
		expect(groupWithoutSent(shown, [post("n1")], none)).toBe(shown);
		const deleted = new Map([["n1", "deleted" as const]]);
		const group = reply(["a", "b"], 2);
		expect(groupWithoutSent(group, [post("n1", "a")], deleted)).toBe(group);
	});
});

describe("answers the viewer deleted or reported here", () => {
	const gone = (list: [string, "deleted" | "unavailable"][]): GonePosts =>
		new Map(list);

	test("a deleted answer goes, but keeps its place over an answer", () => {
		const group = [post("a"), post("b", "a"), post("c")];
		expect(ids(keptAnswers(group, gone([["c", "deleted"]])))).toEqual([
			"a",
			"b",
		]);
		expect(ids(keptAnswers(group, gone([["a", "deleted"]])))).toEqual([
			"a",
			"b",
			"c",
		]);
		const both = gone([
			["a", "deleted"],
			["b", "deleted"],
		]);
		expect(ids(keptAnswers(group, both))).toEqual(["c"]);
	});

	test("a deleted answer keeps its place while its answers are folded", () => {
		const answered = { ...post("a"), replyCount: 1 };
		const deleted = gone([["a", "deleted"]]);
		expect(ids(keptAnswers([answered], deleted, true))).toEqual(["a"]);
		expect(ids(keptAnswers([answered], deleted))).toEqual([]);
	});

	test("a reported answer goes with everything under it", () => {
		const group = [post("a"), post("b", "a"), post("c", "b"), post("d")];
		expect(ids(keptAnswers(group, gone([["a", "unavailable"]])))).toEqual([
			"d",
		]);
	});

	test("the rest of a group starts after what the server still has", () => {
		const loaded = [post("a"), post("b")];
		const deleted = gone([["a", "deleted"]]);
		expect(answersOffset(loaded, deleted)).toBe(1);
		const group = shownGroup({
			extra: [],
			gone: deleted,
			open: false,
			reply: reply(["a", "b"], 3),
			sent: [],
			total: 5,
		});
		expect(ids(group.answers)).toEqual(["b"]);
		expect(group.left).toBe(3);
	});

	test("a group's size ends with its last answer", () => {
		const loaded = [post("a"), post("b"), post("c"), post("d")];
		const total = (count: number, items: CommunityPost[]) =>
			groupTotal({
				gone: gone([["a", "deleted"]]),
				loaded,
				next: { items, limit: 2, offset: 1, total: count },
				replyId: "r",
				sent: [post("n1", "b")],
			});
		// 6 on the server: b, c, d, two more and the one sent here.
		expect(total(6, [post("c"), post("d")])).toBe(6);
		expect(total(9, [post("d")])).toBe(4);
	});

	test("a direct reply keeps its place only over answers that show", () => {
		const deleted = gone([["r", "deleted"]]);
		expect(replyShown(reply([], 0), [], deleted)).toBe(false);
		expect(replyShown(reply(["a"], 0), [], deleted)).toBe(true);
		expect(replyShown(reply([], 0), [post("n1")], deleted)).toBe(true);
		expect(
			replyShown(
				reply(["a"], 0),
				[],
				gone([
					["r", "deleted"],
					["a", "deleted"],
				])
			)
		).toBe(false);
		expect(replyShown(reply(["a"], 2), [], gone([["r", "unavailable"]]))).toBe(
			false
		);
		expect(replyShown(reply([], 0), [], gone([]))).toBe(true);
	});
});

describe("Replying to", () => {
	test("names the answer answered, not the head of the group", () => {
		const group = [post("a"), post("b", "a")];
		expect(replyingToOf(group[0] as CommunityPost, "r", group)).toBeUndefined();
		expect(replyingToOf(group[1] as CommunityPost, "r", group)).toBe("h-a");
	});

	test("says nothing when the answered post is gone", () => {
		const gone = { ...post("a"), gone: true };
		expect(replyingToOf(post("b", "a"), "r", [gone])).toBeUndefined();
	});
});

describe("the posts above a new reply", () => {
	test("walks up as far as the list knows, nearest first", () => {
		const byId = new Map([
			["b", post("b", "a")],
			["a", post("a", "r")],
			["r", post("r", "root")],
		]);
		expect(ids(postsAbove(post("n", "b"), byId))).toEqual(["b", "a", "r"]);
	});
});
