import { describe, expect, test } from "bun:test";
import { ARTICLE_MAX_LENGTH } from "@updatenight/types";
import { ApiError, OfflineError } from "./api-error";
import {
	articleEditPath,
	articleOfEditPath,
	articlePath,
	articleProblem,
	canPass,
	isArticleId,
	isEmptyArticle,
	isImageLink,
	newArticleId,
	newerArticle,
	notReadyToPublish,
	postPagePath,
	sameArticle,
	saveDelay,
	versionOf,
	withOrigin,
} from "./articles";

const ID = "6750aa11bb22cc33dd44ee66";
const CARD = { cover: null, excerpt: "", readingMinutes: 1, title: "One" };

describe("where an article lives", () => {
	test("an article has its own page, any other post its thread", () => {
		expect(postPagePath({ article: CARD, id: ID })).toBe(`/articles/${ID}`);
		expect(postPagePath({ id: ID })).toBe(`/posts/${ID}`);
	});

	test("the editor's address names its article", () => {
		expect(articleOfEditPath(articleEditPath(ID))).toBe(ID);
		expect(articleOfEditPath("/articles/new")).toBeNull();
		expect(articleOfEditPath(articlePath(ID))).toBeNull();
	});

	test("a new id is one the API takes, and never the same", () => {
		const [one, other] = [newArticleId(), newArticleId()];
		expect(isArticleId(one)).toBe(true);
		expect(one).not.toBe(other);
	});
});

describe("isImageLink", () => {
	test("takes https links only, without a name or password", () => {
		expect(isImageLink("https://example.test/a.png")).toBe(true);
		expect(isImageLink("http://example.test/a.png")).toBe(false);
		expect(isImageLink("javascript:alert(1)")).toBe(false);
		expect(isImageLink("data:image/png;base64,AAAA")).toBe(false);
		expect(isImageLink("https://me:pw@example.test/a.png")).toBe(false);
		expect(isImageLink("a.png")).toBe(false);
	});
});

describe("what is written", () => {
	const empty = { cover: null, markdown: " \n", title: " " };

	test("spaces alone are nothing to keep", () => {
		expect(isEmptyArticle(empty)).toBe(true);
		expect(isEmptyArticle({ ...empty, title: "One" })).toBe(false);
		expect(isEmptyArticle({ ...empty, cover: "https://a.test/b" })).toBe(false);
	});

	test("it needs a title and a text within the limit to go out", () => {
		expect(notReadyToPublish(empty)).toContain("title");
		expect(notReadyToPublish({ ...empty, title: "One" })).toContain("Write");
		const long = "a".repeat(ARTICLE_MAX_LENGTH + 5);
		expect(notReadyToPublish({ ...empty, markdown: long, title: "One" })).toBe(
			"The article is 5 characters over the limit of 50,000."
		);
		expect(
			notReadyToPublish({ cover: null, markdown: "Text", title: "One" })
		).toBeNull();
	});

	test("a changed cover is a change", () => {
		expect(sameArticle(empty, { ...empty })).toBe(true);
		expect(sameArticle(empty, { ...empty, cover: "https://a.test/b" })).toBe(
			false
		);
	});

	test("the reactions switch counts, and is on when nothing is said", () => {
		expect(sameArticle(empty, { ...empty, allowReactions: true })).toBe(true);
		expect(sameArticle(empty, { ...empty, allowReactions: false })).toBe(false);
	});
});

describe("saveDelay", () => {
	test("waits for a pause, and stays under the hourly limit", () => {
		expect(saveDelay(null, 1_000_000)).toBe(3000);
		expect(saveDelay(990_000, 1_000_000)).toBe(21_000);
		expect(saveDelay(1000, 1_000_000)).toBe(3000);
	});
});

describe("the same article open in two places", () => {
	const article = {
		cover: null,
		id: ID,
		markdown: "Text",
		published: true,
		savedAt: null,
		title: "One",
	};

	test("a save names its editor and what it started from", () => {
		const version = "2026-12-30T10:00:00.000Z";
		expect(withOrigin("/x", { base: version, editor: ID })).toBe(
			`/x?base=2026-12-30T10%3A00%3A00.000Z&editor=${ID}`
		);
		expect(withOrigin("/x", { base: null, editor: ID })).toBe(
			`/x?base=&editor=${ID}`
		);
		expect(withOrigin("/x", { base: null, editor: ID, published: true })).toBe(
			`/x?base=&editor=${ID}&published=1`
		);
		expect(versionOf({ ...article, version })).toBe(version);
		expect(versionOf({ ...article, savedAt: version })).toBe(version);
		expect(versionOf(article)).toBeNull();
	});

	test("only a conflict that brings the newer text is one", () => {
		const newer = new ApiError(409, "/x", { error: "Newer", newer: article });
		expect(newerArticle(newer)).toEqual(article);
		expect(newerArticle(new ApiError(409, "/x", { error: "Full" }))).toBeNull();
		expect(newerArticle(new ApiError(409, "/x"))).toBeNull();
		expect(newerArticle(new TypeError("network"))).toBeNull();
	});
});

describe("articleProblem", () => {
	const failed = (status: number) => new ApiError(status, "/x");

	test("a conflict says what solves it", () => {
		expect(articleProblem(failed(409), "publish").link?.href).toBe(
			"/people/me?sheet=edit"
		);
		expect(articleProblem(failed(409), "save").link?.href).toBe(
			"/articles/drafts"
		);
	});

	test("says what is wrong in plain words", () => {
		expect(articleProblem(failed(403), "publish").text).toContain("moderator");
		expect(articleProblem(failed(404), "save").text).toContain("deleted");
		expect(articleProblem(failed(429), "save").text).toContain("later");
		expect(articleProblem(failed(500), "save").text).toBe(
			"Your changes are not saved."
		);
		const offline = new OfflineError("/x");
		expect(articleProblem(offline, "save").text).toBe(offline.message);
	});

	test("only a failure that can pass is tried again", () => {
		expect(canPass(new TypeError("network"))).toBe(true);
		expect(canPass(failed(502))).toBe(true);
		expect(canPass(failed(409))).toBe(false);
	});
});
