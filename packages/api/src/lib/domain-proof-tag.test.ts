import { expect, test } from "bun:test";
import { htmlHasToken } from "./domain-verify.ts";

const TOKEN = "0123456789abcdef0123456789abcdef";
const TAG = `<meta name="updatenight-verification" content="${TOKEN}">`;
const BARE = `<meta name=updatenight-verification content=${TOKEN}>`;

test("the tag counts anywhere in the head", () => {
	for (const page of [
		TAG,
		BARE,
		`<!DOCTYPE html><HTML lang=en><HEAD><Title>Acme</Title>${TAG}</HEAD><body></body></HTML>`,
		`<head><!-- a > b --><script>if (a < b) { run("<p>") }</script><noscript><img src="/pixel"></noscript><link rel="icon" href="/x">${TAG}</head>`,
		`<head><meta property="og:title" content="1 > 0">${TAG}`,
	]) {
		expect(htmlHasToken(page, TOKEN)).toBe(true);
	}
});

test("a tag that a visitor could have written does not count", () => {
	for (const page of [
		`<head></head><body>${TAG}</body>`,
		`<head><title>Acme</title></head>${TAG}`,
		`<title>Acme</title><p>Hello</p>${TAG}`,
		`<head><title>${TAG}</title></head>`,
		`<head><!-- ${TAG} --></head>`,
		`<head><script type="application/json">{"post":"${BARE}"}</script></head>`,
		`<head><style>${BARE}</style><template>${TAG}</template></head>`,
		`<head><meta property="og:description" content="look: ${BARE}"></head>`,
		`<head><meta name="description" content='${TAG}'></head>`,
		`<head><script>${BARE}`,
		`<head><!-- ${BARE}`,
	]) {
		expect(htmlHasToken(page, TOKEN)).toBe(false);
	}
});

test("the first of two equal attributes is the one a browser reads", () => {
	expect(
		htmlHasToken(
			`<meta name="description" name="updatenight-verification" content="${TOKEN}">`,
			TOKEN
		)
	).toBe(false);
});

test("a page made to be slow is read at once", () => {
	const started = Date.now();
	for (const piece of [
		"<meta ",
		'<meta "',
		"<",
		"<!--",
		"<meta a",
		"<title>",
	]) {
		htmlHasToken(piece.repeat(Math.floor(262_144 / piece.length)), TOKEN);
	}
	htmlHasToken(`<meta ${"a".repeat(260_000)}>`, TOKEN);
	expect(Date.now() - started).toBeLessThan(2000);
});
