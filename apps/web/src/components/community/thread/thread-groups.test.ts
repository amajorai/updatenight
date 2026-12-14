import { describe, expect, test } from "bun:test";
import type { CommunityPost, ThreadReply } from "@updatenight/types";
import {
	postsAbove,
	replyingToOf,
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
