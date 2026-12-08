import { describe, expect, test } from "bun:test";
import type { IssueSummary } from "@updatenight/types/newsletter";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { loadNewsletterSitemap, newsletterSitemapPaths } from "./sitemap-paths";

const SERVER = "https://api.example.test";
const { answer, calls } = fakeFetch({ serverUrl: SERVER });

function issue(
	id: string,
	kind: IssueSummary["kind"],
	sentAt: string | null = "2026-12-05T02:00:00.000Z"
): IssueSummary {
	return {
		id,
		kind,
		periodKey: "2026-12-05",
		preheader: "",
		sentAt,
		slug: `${kind}-${id}`,
		status: "sent",
		subject: id,
	};
}

describe("newsletterSitemapPaths", () => {
	test("lists the newsletter page and the weekly issues, never the daily ones", () => {
		expect(
			newsletterSitemapPaths([
				issue("a", "weekly"),
				issue("b", "daily"),
				issue("c", "weekly", null),
			])
		).toEqual([
			{ path: "/newsletter", priority: "0.7" },
			{
				path: "/newsletter/weekly-a",
				lastmod: "2026-12-05T02:00:00.000Z",
				priority: "0.5",
			},
			{ path: "/newsletter/weekly-c", lastmod: undefined, priority: "0.5" },
		]);
	});
});

describe("loadNewsletterSitemap", () => {
	test("walks the archive by its cursor until the last page", async () => {
		answer((url) => {
			const before = new URL(url).searchParams.get("before");
			return Response.json(
				before
					? { issues: [issue("b", "weekly")], nextBefore: null }
					: {
							issues: [issue("a", "weekly")],
							nextBefore: "2026-11-28T02:00:00Z",
						}
			);
		});

		const paths = await loadNewsletterSitemap();
		expect(paths.map((item) => item.path)).toEqual([
			"/newsletter",
			"/newsletter/weekly-a",
			"/newsletter/weekly-b",
		]);
		expect(calls.map((call) => call.url)).toEqual([
			`${SERVER}/api/newsletter/issues?kind=weekly&limit=50`,
			`${SERVER}/api/newsletter/issues?kind=weekly&before=2026-11-28T02%3A00%3A00Z&limit=50`,
		]);
	});

	test("keeps what it read when the API stops answering", async () => {
		answer((url) =>
			new URL(url).searchParams.get("before")
				? new Response("down", { status: 503 })
				: Response.json({
						issues: [issue("a", "weekly")],
						nextBefore: "2026-11-28T02:00:00Z",
					})
		);

		expect((await loadNewsletterSitemap()).map((item) => item.path)).toEqual([
			"/newsletter",
			"/newsletter/weekly-a",
		]);
	});
});
