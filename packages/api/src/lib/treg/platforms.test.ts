import { describe, expect, it } from "bun:test";
import {
	buildPostCall,
	escapeLinkedInText,
	formatSocialText,
	LINKEDIN_VERSION,
	postizChannelType,
	postResultFrom,
} from "./platforms.ts";

const noHeaders = new Headers();

describe("formatSocialText", () => {
	it("adds the suffix and link on their own lines", () => {
		expect(
			formatSocialText("  Hello  ", {
				maxLength: 280,
				suffix: "#un",
				linkUrl: "https://u.com/a",
			})
		).toBe("Hello\n\n#un\nhttps://u.com/a");
		expect(formatSocialText("Hello", { maxLength: 280 })).toBe("Hello");
	});

	it("cuts the text, not the link, to fit", () => {
		const text = formatSocialText("a".repeat(100), {
			maxLength: 60,
			linkUrl: "https://u.com/a",
		});
		expect(text.length).toBeLessThanOrEqual(60);
		expect(text.endsWith("…\n\nhttps://u.com/a")).toBe(true);
	});
});

describe("escapeLinkedInText", () => {
	it("escapes LinkedIn's markup characters", () => {
		expect(escapeLinkedInText("a (b) [c] {d} <e> @f | ~g *h _i \\j")).toBe(
			"a \\(b\\) \\[c\\] \\{d\\} \\<e\\> \\@f \\| \\~g \\*h \\_i \\\\j"
		);
	});
});

describe("buildPostCall", () => {
	it("posts to X with the text", () => {
		expect(buildPostCall({ platform: "x", text: "Hi" })).toEqual({
			ok: true,
			call: {
				endpointId: "x.x.post.create",
				method: "POST",
				body: { text: "Hi" },
			},
		});
	});

	it("posts to LinkedIn with its headers and escaped text", () => {
		const built = buildPostCall({
			platform: "linkedin",
			text: "Hi (all)",
			resourceRef: "urn:li:person:abc",
		});
		expect(built.ok && built.call.headers).toEqual({
			"LinkedIn-Version": LINKEDIN_VERSION,
			"X-Restli-Protocol-Version": "2.0.0",
		});
		expect(built.ok && built.call.body?.commentary).toBe("Hi \\(all\\)");
		expect(built.ok && built.call.body?.author).toBe("urn:li:person:abc");
	});

	it("posts to a Facebook Page with the link as a preview", () => {
		const built = buildPostCall({
			platform: "facebook",
			text: "Hi",
			resourceRef: "123",
			linkUrl: "https://u.com/a",
		});
		expect(built.ok && built.call).toEqual({
			endpointId: "facebook.facebook.page.post.create",
			method: "POST",
			query: { page_id: "123" },
			body: { message: "Hi", link: "https://u.com/a" },
		});
	});

	it("stages an Instagram post with its picture", () => {
		const built = buildPostCall({
			platform: "instagram",
			text: "Hi",
			resourceRef: "1784",
			mediaUrl: "https://u.com/p.jpg",
		});
		expect(built.ok && built.call.query).toEqual({
			ig_user_id: "1784",
			image_url: "https://u.com/p.jpg",
			caption: "Hi",
		});
	});

	it("posts to a Postiz channel with its type", () => {
		const built = buildPostCall({
			platform: "postiz",
			text: "Hi",
			resourceRef: "chan-1",
			postizChannelType: "bluesky",
		});
		const posts = built.ok ? (built.call.body?.posts as unknown[]) : [];
		expect(posts[0]).toEqual({
			integration: { id: "chan-1" },
			value: [{ content: "Hi", image: [] }],
			settings: { __type: "bluesky" },
		});
	});

	it("says what is missing", () => {
		expect(buildPostCall({ platform: "linkedin", text: "Hi" })).toEqual({
			ok: false,
			error: "Add the author URN to this account first.",
		});
		expect(
			buildPostCall({ platform: "instagram", text: "Hi", resourceRef: "1" })
		).toEqual({ ok: false, error: "Instagram needs a public image link." });
		expect(
			buildPostCall({ platform: "postiz", text: "Hi", resourceRef: "c" })
		).toEqual({ ok: false, error: "Postiz did not list that integration." });
	});
});

describe("postResultFrom", () => {
	it("builds the link of each post", () => {
		const xData = { data: { data: { id: "99" } }, headers: noHeaders };
		expect(postResultFrom("x", "@un", xData).externalUrl).toBe(
			"https://x.com/un/status/99"
		);
		expect(postResultFrom("x", "", xData).externalUrl).toBe(
			"https://x.com/i/status/99"
		);
		const li = postResultFrom("linkedin", "", {
			data: null,
			headers: new Headers({ "x-restli-id": "urn:li:share:7" }),
		});
		expect(li).toEqual({
			externalId: "urn:li:share:7",
			externalUrl: "https://www.linkedin.com/feed/update/urn:li:share:7/",
		});
		expect(
			postResultFrom("facebook", "", {
				data: { id: "1_2" },
				headers: noHeaders,
			}).externalUrl
		).toBe("https://www.facebook.com/1_2");
		expect(
			postResultFrom("postiz", "", {
				data: [{ postId: "p1", integration: "c" }],
				headers: noHeaders,
			})
		).toEqual({ externalId: "p1", externalUrl: null });
		expect(postResultFrom("x", "", { data: {}, headers: noHeaders })).toEqual({
			externalId: null,
			externalUrl: null,
		});
	});

	it("finds a Postiz channel's type", () => {
		const list = [
			{ id: "a", identifier: "x" },
			{ id: "b", identifier: "linkedin-page" },
		];
		expect(postizChannelType(list, "b")).toBe("linkedin-page");
		expect(postizChannelType({ integrations: list }, "a")).toBe("x");
		expect(postizChannelType(list, "c")).toBeNull();
	});
});
