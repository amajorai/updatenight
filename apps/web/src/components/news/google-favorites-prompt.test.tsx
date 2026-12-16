import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	GOOGLE_FAVORITES_URL,
	GoogleFavoritesPrompt,
} from "./google-favorites-prompt";

describe("GoogleFavoritesPrompt", () => {
	test("links to Google's favorites page for the live domain", () => {
		const url = new URL(GOOGLE_FAVORITES_URL);
		expect(url.origin).toBe("https://www.google.com");
		expect(url.pathname).toBe("/preferences/favorites");
		expect(url.searchParams.get("q")).toBe("updatenight.com");
	});

	test("the server leaves it out, so a hidden prompt never flashes", () => {
		expect(renderToStaticMarkup(<GoogleFavoritesPrompt />)).toBe("");
	});
});
