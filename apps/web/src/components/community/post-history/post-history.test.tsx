import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { PostVersion, StaffPostVersion } from "@updatenight/types";
import { renderToStaticMarkup } from "react-dom/server";
import { editedPosts, rememberEdit } from "../edit-post/edited-posts";
import { EditedLabel } from "./edited-label";
import { closePostHistory, openPostHistory } from "./history-address";
import { HistoryVersion } from "./history-version";

let search = "";
// Another test may have replaced next/navigation with only what it needs.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	useSearchParams: () => new URLSearchParams(search),
}));

// What the host hands to the dialog it is drawn with.
const given: { backStep?: boolean; open?: boolean }[] = [];
const credenza = await import("@updatenight/ui/components/credenza");
const RealCredenza = credenza.Credenza;
mock.module("@updatenight/ui/components/credenza", () => ({
	...credenza,
	Credenza: (props: Parameters<typeof RealCredenza>[0]) => {
		given.push({ backStep: props.backStep, open: props.open });
		return <RealCredenza {...props} />;
	},
}));

const { PostHistoryHost } = await import("./history-host");

const OLD_THEN_NEW = /<del[^>]*>old<\/del><ins[^>]*>new<\/ins>/;
const AT = "2026-12-01T10:00:00.000Z";

const version = (
	body: string,
	more: Partial<PostVersion> = {}
): PostVersion => ({
	at: AT,
	content: { attachments: [], body, tags: [], type: "discussion" },
	version: 1,
	...more,
});

const draw = (now: PostVersion | StaffPostVersion, before?: PostVersion) =>
	renderToStaticMarkup(
		<HistoryVersion before={before} name="Current version" version={now} />
	);

afterEach(() => {
	given.length = 0;
	search = "";
});

describe("the edited label", () => {
	const label = (edited?: { at: string; byModerator?: true }) =>
		renderToStaticMarkup(<EditedLabel post={{ edited, id: "p1" }} />);

	test("is not there for a post that was never edited", () => {
		expect(label()).toBe("");
	});

	test("is a button with the time, and names a moderator", () => {
		const html = label({ at: AT });
		expect(html).toStartWith("<button");
		expect(html).toContain("Edited ");
		expect(html).toContain(`dateTime="${AT}"`);
		expect(html).not.toContain("moderator");
		expect(label({ at: AT, byModerator: true })).toContain(
			"Edited by a moderator"
		);
	});

	test("comes with the answer to an edit made in this tab", () => {
		const post = {
			author: { handle: "ada", name: "Ada" },
			body: "New words",
			createdAt: AT,
			edited: { at: AT },
			id: "p1",
			liked: false,
			likeCount: 0,
			replyCount: 0,
			replyToId: null,
			rootId: null,
			tags: [],
			target: null,
			type: "discussion" as const,
		};
		rememberEdit(post);
		expect(editedPosts.get("p1")).toEqual({
			attachments: undefined,
			body: "New words",
			edited: { at: AT },
			tags: [],
		});
	});
});

describe("a version in the history", () => {
	test("marks what is new and what went", () => {
		const html = draw(version("Hello new world"), version("Hello old world"));
		expect(html).toMatch(OLD_THEN_NEW);
	});

	test("never makes HTML of the text of a post", () => {
		const html = draw(
			version('Hi <img src=x onerror="alert(1)"> <b>you</b>'),
			version("Hi <script>alert(1)</script>")
		);
		expect(html).not.toContain("<img");
		expect(html).not.toContain("<script");
		expect(html).not.toContain("<b>");
		expect(html).toContain("&lt;");
	});

	test("says that a photo is not public any more, without an address", () => {
		const photo = { alt: "Desk", height: 30, id: "a", url: "", width: 40 };
		const content = (gone?: true) => ({
			attachments: [{ ...photo, ...(gone && { gone }) }],
			body: "Hello",
			tags: [],
			type: "discussion" as const,
		});
		const html = draw(version("", { content: content(true) }));
		expect(html).toContain("Not public any more");
		expect(html).not.toContain("<img");
		expect(html).not.toContain("href");
		expect(draw(version("", { content: content() }))).toContain("<img");
	});

	test("says that only moderators can read one without content", () => {
		const html = draw(version("", { content: null }));
		expect(html).toContain("Only moderators can see this version.");
	});

	test("names the moderator to moderators only", () => {
		const open = draw(version("Clean", { byModerator: true }));
		expect(open).toContain("by a moderator");
		const staff = draw({
			...version("Clean", { byModerator: true }),
			current: true,
			editor: "Mia",
		} as StaffPostVersion);
		expect(staff).toContain("by Mia, moderator");
	});
});

describe("the dialog of the history", () => {
	test("opens from the address and adds no second Back step", () => {
		renderToStaticMarkup(<PostHistoryHost signedInHint={false} />);
		search = "history=p1";
		renderToStaticMarkup(<PostHistoryHost signedInHint={false} />);
		expect(given).toEqual([
			{ backStep: false, open: false },
			{ backStep: false, open: true },
		]);
	});
});

describe("the address of the history", () => {
	const kept = Object.getOwnPropertyDescriptor(globalThis, "window");
	const steps: [string, unknown, string?][] = [];
	const page = {
		history: {
			back: () => steps.push(["back", null]),
			pushState: (state: unknown, _: string, url: string) => {
				page.history.state = state;
				steps.push(["push", state, url]);
			},
			replaceState: (state: unknown, _: string, url: string) =>
				steps.push(["replace", state, url]),
			state: null as unknown,
		},
		location: { href: "https://example.test/community?tab=new#p9" },
	};

	beforeEach(() => {
		steps.length = 0;
		page.history.state = null;
		page.location.href = "https://example.test/community?tab=new#p9";
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: page,
		});
	});
	afterEach(() => {
		if (kept) {
			Object.defineProperty(globalThis, "window", kept);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	test("keeps the rest of the page, and closing it goes back", () => {
		openPostHistory("p1");
		expect(steps[0]?.[2]).toBe("/community?tab=new&history=p1#p9");
		closePostHistory();
		expect(steps[1]?.[0]).toBe("back");
	});

	test("opened by a link, closing it stays on the page", () => {
		page.location.href = "https://example.test/community?tab=new&history=p1";
		closePostHistory();
		expect(steps).toEqual([["replace", null, "/community?tab=new"]]);
	});
});
