import { describe, expect, test } from "bun:test";
import {
	canonicalizeUrl,
	extractUrlsFromText,
	keepableUrls,
	linkFromAnswer,
	repoLinkFromAnswer,
	skipReasonForUrl,
} from "./canonical-url.ts";

describe("canonicalizeUrl", () => {
	test("lower-cases the host, drops www, fragment and trailing slash", () => {
		expect(canonicalizeUrl("https://WWW.Example.COM/Path/#section")).toBe(
			"https://example.com/Path"
		);
		expect(canonicalizeUrl("https://example.com/")).toBe("https://example.com");
	});

	test("upgrades http and drops default ports", () => {
		expect(canonicalizeUrl("http://example.com:80/a")).toBe(
			"https://example.com/a"
		);
		expect(canonicalizeUrl("https://example.com:8443/a")).toBe(
			"https://example.com:8443/a"
		);
	});

	test("drops tracking params and sorts the rest", () => {
		expect(
			canonicalizeUrl(
				"https://example.com/a?utm_source=x&b=2&fbclid=1&a=1&gclid=2&ref=hn&si=abc&ref_src=t"
			)
		).toBe("https://example.com/a?a=1&b=2");
	});

	test("maps Twitter mirrors onto x.com and drops share params", () => {
		for (const host of [
			"twitter.com",
			"mobile.twitter.com",
			"fixupx.com",
			"fxtwitter.com",
			"vxtwitter.com",
		]) {
			expect(
				canonicalizeUrl(`https://${host}/user/status/123?s=20&t=abc`)
			).toBe("https://x.com/user/status/123");
		}
	});

	test("keeps s and t on hosts other than x.com", () => {
		expect(canonicalizeUrl("https://example.com/search?s=term")).toBe(
			"https://example.com/search?s=term"
		);
	});

	test("maps youtu.be onto youtube.com/watch", () => {
		expect(canonicalizeUrl("https://youtu.be/dQw4w9WgXcQ?si=xyz")).toBe(
			"https://youtube.com/watch?v=dQw4w9WgXcQ"
		);
		expect(canonicalizeUrl("https://youtu.be/dQw4w9WgXcQ?t=42")).toBe(
			"https://youtube.com/watch?t=42&v=dQw4w9WgXcQ"
		);
		expect(
			canonicalizeUrl("https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share")
		).toBe("https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ");
	});

	test("maps GitHub repo root links onto the repo", () => {
		expect(canonicalizeUrl("https://github.com/Owner/Repo/tree/main")).toBe(
			"https://github.com/owner/repo"
		);
		expect(
			canonicalizeUrl("https://github.com/owner/repo/blob/master/README.md")
		).toBe("https://github.com/owner/repo");
		expect(canonicalizeUrl("https://github.com/owner/repo.git")).toBe(
			"https://github.com/owner/repo"
		);
		expect(canonicalizeUrl("https://github.com/owner/repo#readme")).toBe(
			"https://github.com/owner/repo"
		);
		expect(
			canonicalizeUrl("https://github.com/owner/repo/tree/main/packages/core")
		).toBe("https://github.com/owner/repo/tree/main/packages/core");
	});

	test("rejects non-web URLs", () => {
		expect(canonicalizeUrl("ftp://example.com")).toBeNull();
		expect(canonicalizeUrl("not a url")).toBeNull();
		expect(canonicalizeUrl("https://user:pw@example.com")).toBeNull();
	});
});

describe("skipReasonForUrl", () => {
	test("skips chat platform links, gifs, media files and own links", () => {
		expect(skipReasonForUrl("https://discord.com/channels/1/2/3")).toBe(
			"chat platform link"
		);
		expect(skipReasonForUrl("https://discord.gg/abc")).toBe(
			"chat platform link"
		);
		expect(skipReasonForUrl("https://cdn.discordapp.com/a/b.png")).toBe(
			"chat platform link"
		);
		expect(skipReasonForUrl("https://media.discordapp.net/x")).toBe(
			"chat platform link"
		);
		expect(skipReasonForUrl("https://t.me/updatenightnews")).toBe(
			"chat platform link"
		);
		expect(skipReasonForUrl("https://tenor.com/view/cat")).toBe("gif");
		expect(skipReasonForUrl("https://media.giphy.com/x")).toBe("gif");
		expect(skipReasonForUrl("https://example.com/image.PNG")).toBe(
			"media file"
		);
		expect(skipReasonForUrl("https://example.com/clip.mp4")).toBe("media file");
		expect(skipReasonForUrl("https://app.updatenight.com/tools/x")).toBe(
			"own site"
		);
	});

	test("keeps product, repo and article links", () => {
		expect(skipReasonForUrl("https://github.com/owner/repo")).toBeNull();
		expect(skipReasonForUrl("https://x.com/user/status/1")).toBeNull();
		expect(skipReasonForUrl("https://notdiscord.com")).toBeNull();
	});
});

describe("extractUrlsFromText", () => {
	test("trims punctuation and unmatched parens", () => {
		expect(
			extractUrlsFromText(
				"see (https://example.com/a), and [docs](https://docs.example.com/x). Also https://en.wikipedia.org/wiki/Foo_(bar)!"
			)
		).toEqual([
			"https://example.com/a",
			"https://docs.example.com/x",
			"https://en.wikipedia.org/wiki/Foo_(bar)",
		]);
	});

	test("ignores Discord angle brackets", () => {
		expect(extractUrlsFromText("<https://example.com/x>")).toEqual([
			"https://example.com/x",
		]);
	});
});

describe("keepableUrls", () => {
	test("canonicalizes, dedupes and drops skipped links", () => {
		expect(
			keepableUrls([
				"https://www.example.com/?utm_source=a",
				"https://example.com",
				"https://tenor.com/view/x",
				"https://twitter.com/a/status/1",
				"https://x.com/a/status/1?s=46",
			])
		).toEqual(["https://example.com", "https://x.com/a/status/1"]);
	});
});

describe("links in a model's answer", () => {
	const REPO = "https://github.com/acme/ui";

	test("a link with a note behind it is a guess and is not used", () => {
		expect(linkFromAnswer(` ${REPO} `)).toBe(REPO);
		expect(linkFromAnswer("https://acme.dev/a,b?x=1;2")).toBe(
			"https://acme.dev/a,b?x=1;2"
		);
		expect(linkFromAnswer(`${REPO} (inferred from the name)`)).toBeUndefined();
		expect(linkFromAnswer(`${REPO}, 1.0, null`)).toBeUndefined();
		expect(linkFromAnswer(`${REPO}/${"0".repeat(1000)}`)).toBeUndefined();
		expect(linkFromAnswer("not stated")).toBeUndefined();
		expect(linkFromAnswer("")).toBeUndefined();
		expect(linkFromAnswer(null)).toBeUndefined();
	});

	test("of several links the first one counts", () => {
		expect(linkFromAnswer(`${REPO}, ${REPO}.git`)).toBe(REPO);
		expect(linkFromAnswer(`${REPO},${REPO}.git`)).toBe(REPO);
		expect(linkFromAnswer(`${REPO}, `)).toBe(REPO);
	});

	test("a GitHub link names a repository, not only its owner", () => {
		expect(repoLinkFromAnswer(REPO)).toBe(REPO);
		expect(repoLinkFromAnswer("https://github.com/acme")).toBeUndefined();
		expect(repoLinkFromAnswer(`${REPO}${"-or".repeat(50)}`)).toBeUndefined();
		expect(repoLinkFromAnswer("https://github.com/orgs/acme")).toBeUndefined();
		expect(repoLinkFromAnswer(`${REPO}/releases/latest`)).toBe(REPO);
		expect(repoLinkFromAnswer(`${REPO}/tree/main/skills/a`)).toBe(
			`${REPO}/tree/main/skills/a`
		);
		expect(repoLinkFromAnswer("https://gitlab.com/acme")).toBe(
			"https://gitlab.com/acme"
		);
	});
});
