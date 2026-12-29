import { describe, expect, it } from "bun:test";
import {
	githubCandidates,
	PAGE_CANDIDATES_MAX,
	pageImageCandidates,
	planNewsImage,
	xPostCandidates,
	xPostId,
	youtubeVideoId,
} from "./news-image-sources.ts";

describe("where a story's picture is looked for", () => {
	it("reads YouTube video ids from every link shape", () => {
		for (const url of [
			"https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10",
			"https://youtu.be/dQw4w9WgXcQ?si=abc",
			"https://m.youtube.com/shorts/dQw4w9WgXcQ",
			"https://youtube.com/live/dQw4w9WgXcQ",
		]) {
			expect(youtubeVideoId(url)).toBe("dQw4w9WgXcQ");
		}
		expect(youtubeVideoId("https://www.youtube.com/@channel")).toBeUndefined();
		expect(youtubeVideoId("https://notyoutube.com/watch?v=dQw4w9WgXcQ")).toBe(
			undefined
		);
	});

	it("plans the maxres then the hq thumbnail for a video", () => {
		expect(planNewsImage("https://youtu.be/dQw4w9WgXcQ")).toEqual({
			kind: "candidates",
			candidates: [
				{
					source: "youtube",
					url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
				},
				{
					source: "youtube",
					url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
				},
			],
		});
	});

	it("reads post ids of x.com and twitter.com, and nothing from profiles", () => {
		expect(xPostId("https://x.com/OpenAI/status/1234567890/photo/1")).toBe(
			"1234567890"
		);
		expect(xPostId("https://twitter.com/i/web/status/42")).toBe("42");
		expect(xPostId("https://mobile.twitter.com/a/statuses/7?s=20")).toBe("7");
		expect(xPostId("https://x.com/OpenAI")).toBeUndefined();
		expect(planNewsImage("https://x.com/OpenAI/status/99")).toEqual({
			kind: "x-post",
			id: "99",
		});
		expect(planNewsImage("https://x.com/OpenAI")).toEqual({
			kind: "none",
			reason: "x-post-without-media",
		});
	});

	it("reads GitHub repository pages only, and normal pages otherwise", () => {
		expect(planNewsImage("https://github.com/owner/repo")).toEqual({
			kind: "page",
			github: true,
		});
		expect(planNewsImage("https://github.com/owner")).toEqual({
			kind: "none",
			reason: "no-image",
		});
		expect(planNewsImage("https://example.com/post")).toEqual({
			kind: "page",
			github: false,
		});
		expect(planNewsImage("not a url")).toEqual({
			kind: "none",
			reason: "no-image",
		});
	});
});

describe("picture candidates of a page", () => {
	it("takes og:image first, then a different twitter:image, resolved against the page", () => {
		const html = `<head>
			<meta name="twitter:image" content="/tw.png">
			<meta property="og:image" content="https://cdn.example.com/og.jpg">
		</head>`;
		expect(pageImageCandidates(html, "https://example.com/a/b")).toEqual([
			{ source: "og", url: "https://cdn.example.com/og.jpg" },
			{ source: "twitter", url: "https://example.com/tw.png" },
		]);
	});

	it("keeps one candidate when both tags name the same picture, and drops plain http", () => {
		const same = `<meta property="og:image" content="https://e.com/p.jpg"><meta name="twitter:image" content="https://e.com/p.jpg">`;
		expect(pageImageCandidates(same, "https://e.com/")).toHaveLength(1);
		const insecure = `<meta property="og:image" content="http://e.com/p.jpg">`;
		expect(pageImageCandidates(insecure, "https://e.com/")).toEqual([]);
	});

	it("adds every og picture and the article pictures, lazy ones by data-src, narrow ones left out", () => {
		const html = `<head>
			<meta property="og:image" content="https://e.com/1.jpg">
			<meta property="og:image:width" content="1200">
			<meta property="og:image" content="https://e.com/2.jpg">
		</head><body><nav><img src="/nav.png"></nav><article>
			<img src="/3.jpg" alt="chart">
			<img src="data:image/gif;base64,R0lGOD" data-src="https://cdn.e.com/4.jpg">
			<img src="/thumb.jpg" width="120">
			<img src="https://e.com/1.jpg">
		</article></body>`;
		expect(pageImageCandidates(html, "https://e.com/a")).toEqual([
			{ source: "og", url: "https://e.com/1.jpg" },
			{ source: "og", url: "https://e.com/2.jpg" },
			{ source: "article", url: "https://e.com/3.jpg" },
			{ source: "article", url: "https://cdn.e.com/4.jpg" },
		]);
		const byline = `<article>
			<img alt="The author" sizes="125px" src="https://e.com/author.jpg">
			<img src="https://cdn.e.com/shot.jpg?crop=0,0,100,50&w=2400">
			<img src="https://cdn.e.com/shot.jpg?crop=0,10,100,80&w=1200">
		</article>`;
		expect(pageImageCandidates(byline, "https://e.com/a")).toEqual([
			{
				source: "article",
				url: "https://cdn.e.com/shot.jpg?crop=0,0,100,50&w=2400",
			},
		]);
		const many = `<main>${Array.from(
			{ length: PAGE_CANDIDATES_MAX + 5 },
			(_, index) => `<img src="/p${index}.jpg">`
		).join("")}</main>`;
		expect(pageImageCandidates(many, "https://e.com/a")).toHaveLength(
			PAGE_CANDIDATES_MAX
		);
	});

	it("reads the widest srcset address of a picture without a plain one", () => {
		const html = `<article>
			<img srcset="/s-480.jpg 480w, https://cdn.e.com/w_1200,h_800/s.jpg 1200w, /s-800.jpg 800w">
			<img src="data:image/gif;base64,R0lGOD" data-srcset="/d.jpg 1x, /d@2x.jpg 2x">
			<img src="data:image/gif;base64,R0lGOD">
		</article>`;
		expect(
			pageImageCandidates(html, "https://e.com/a").map((found) => found.url)
		).toEqual([
			"https://cdn.e.com/w_1200,h_800/s.jpg",
			"https://e.com/d@2x.jpg",
		]);
	});

	it("keeps an uploaded GitHub social preview and drops the generated card", () => {
		const generated = `<meta property="og:image" content="https://opengraph.githubassets.com/abc/owner/repo">`;
		expect(
			githubCandidates(generated, "https://github.com/owner/repo")
		).toEqual([]);
		const uploaded = `<meta property="og:image" content="https://repository-images.githubusercontent.com/1/2">`;
		expect(githubCandidates(uploaded, "https://github.com/owner/repo")).toEqual(
			[
				{
					source: "github-card",
					url: "https://repository-images.githubusercontent.com/1/2",
				},
			]
		);
		const readme = `${uploaded}<article><img src="/owner/repo/raw/main/demo.png"></article>`;
		expect(
			githubCandidates(readme, "https://github.com/owner/repo").map(
				(found) => found.source
			)
		).toEqual(["github-card", "article"]);
	});

	it("takes photos and video thumbnails of a post, never the author pictures", () => {
		const answer = {
			tweet: {
				author: {
					avatar_url: "https://pbs.twimg.com/profile_images/1/a.jpg",
					banner_url: "https://pbs.twimg.com/profile_banners/1/b",
				},
				media: {
					photos: [{ url: "https://pbs.twimg.com/media/A.jpg" }],
					videos: [
						{
							thumbnail_url:
								"https://pbs.twimg.com/amplify_video_thumb/1/img/B.jpg",
							url: "https://video.twimg.com/b.mp4",
						},
					],
				},
			},
		};
		expect(xPostCandidates(answer)).toEqual([
			{ source: "x-post", url: "https://pbs.twimg.com/media/A.jpg" },
			{
				source: "x-post",
				url: "https://pbs.twimg.com/amplify_video_thumb/1/img/B.jpg",
				video: "https://video.twimg.com/b.mp4",
			},
		]);
		expect(xPostCandidates({ tweet: { author: answer.tweet.author } })).toEqual(
			[]
		);
		expect(xPostCandidates(null)).toEqual([]);
	});
});
