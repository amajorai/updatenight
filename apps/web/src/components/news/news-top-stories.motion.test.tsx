import { expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { NewsStory } from "./news-card";

// The like button of a story reads the app router, which a static render has
// not got.
mock.module("next/navigation", () => ({
	usePathname: () => "/news",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

// A static render plays nothing, so this stand-in writes down what each
// story's video is told.
mock.module("./story-motion", () => ({
	StoryMotion: ({
		photo,
		shown = true,
	}: {
		photo: { url: string };
		shown?: boolean;
	}) => <i data-shown={String(shown)} data-video={photo.url} />,
}));

const { NewsTopStories } = await import("./news-top-stories");

const VIDEO = /data-shown="(\w+)" data-video="[^"]*\/(\w)\.mp4"/g;

const story = (id: string): NewsStory => ({
	_id: id,
	image: `https://img.example.com/${id}.png`,
	media: [{ kind: "video", url: `https://img.example.com/${id}.mp4` }],
	postedAt: "2026-12-07T10:00:00.000Z",
	sourceName: "Example Wire",
	sourceUrl: `https://news.example.com/${id}`,
	summary: `Summary ${id}`,
	title: `Title ${id}`,
});

test("only the top story on show plays its video", () => {
	const html = renderToStaticMarkup(
		<NewsTopStories stories={["a", "b", "c"].map(story)} />
	);
	const told = [...html.matchAll(VIDEO)].map(([, shown, id]) => [id, shown]);
	expect(told).toEqual([
		["a", "true"],
		["b", "false"],
		["c", "false"],
	]);
});
