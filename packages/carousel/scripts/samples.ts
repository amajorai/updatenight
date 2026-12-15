// Draws sample carousels from Update Night's public API, so the template
// can be checked by eye with a real day:
//   bun scripts/samples.ts [output folder] [YYYY-MM-DD]
// It writes one PNG per slide and format. The "day" set is picked as a real
// post is (see `pickSlides`): every slide has a picture, and an item without
// one is left out. The "edge"
// set has the hard cases (a tool with only a logo, tall pictures, very long
// names, other scripts) and the "bare" set the safety net, a slide without a
// picture.

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ImageResponse } from "@takumi-rs/image-response";
import { createElement } from "react";
import {
	type CarouselFormat,
	compact,
	hasPicture,
	loadImage,
	type NewsSlide,
	pickSlides,
	renderCarousel,
	type Slide,
	type ToolSlide,
} from "../src/index";
import { sizeOf } from "../src/picture";

const API = "https://api.updatenight.com/api";
const FORMATS: CarouselFormat[] = ["portrait", "square"];
const SENTENCE_END = /(?<=[.!?])\s+/;
const MAX_POINT = 105;

interface Entry {
	brand?: { logo?: string; name?: string } | null;
	categories?: string[];
	description?: string;
	github?: { stars?: number };
	homepageUrl?: string;
	kind: string;
	name: string;
	ogImage?: string;
	pricing?: string;
	publishedAt?: string;
	repoUrl?: string;
	screenshots?: string[];
	tagline?: string;
}

interface Story {
	category?: string;
	image?: string;
	outlet?: { logo?: string | null; name?: string } | null;
	postedAt?: string;
	sourceName?: string;
	sourceUrl?: string;
	summary?: string;
	title: string;
	whyItMatters?: string;
}

const PRICING: Record<string, string> = {
	free: "Free",
	freemium: "Free plan",
	"open-source": "Open source",
	paid: "Paid",
};

async function list<T>(path: string): Promise<T[]> {
	const res = await fetch(`${API}${path}`);
	if (!res.ok) {
		throw new Error(`${path} answered ${res.status}`);
	}
	const body = (await res.json()) as { items?: T[] };
	return body.items ?? [];
}

/**
 * The API has no key points for a tool. As a stand-in, the short sentences
 * of the description after the first, when there are at least two.
 */
function pointsFrom(description: string | undefined): string[] | undefined {
	const short = (description ?? "")
		.split(SENTENCE_END)
		.slice(1)
		.filter((sentence) => sentence.length <= MAX_POINT)
		.slice(0, 3);
	return short.length >= 2 ? short : undefined;
}

async function toolSlide(entry: Entry): Promise<ToolSlide> {
	// The picture of the entry's card on the site.
	const [cover, logo] = await Promise.all([
		loadImage(entry.ogImage ?? entry.screenshots?.[0]),
		loadImage(entry.brand?.logo),
	]);
	const stars = entry.github?.stars;
	return {
		type: "tool",
		kind: entry.kind,
		name: entry.name,
		tagline: entry.tagline,
		description: entry.description,
		points: pointsFrom(entry.description),
		categories: entry.categories,
		cover,
		logo,
		maker: entry.brand?.name,
		link: entry.homepageUrl ?? entry.repoUrl,
		facts: [
			stars ? `${compact(stars)} stars` : "",
			PRICING[entry.pricing ?? ""] ?? "",
		].filter(Boolean),
	};
}

async function newsSlide(story: Story): Promise<NewsSlide> {
	// The story's own picture, else its outlet's logo.
	const [image, logo] = await Promise.all([
		loadImage(story.image),
		loadImage(story.outlet?.logo),
	]);
	return {
		type: "news",
		title: story.title,
		summary: story.summary,
		whyItMatters: story.whyItMatters,
		image,
		logo,
		sourceName: story.sourceName,
		sourceUrl: story.sourceUrl,
		category: story.category,
		postedAt: story.postedAt,
	};
}

const PHONE = { width: 780, height: 1688 };

/**
 * EXAMPLE DATA: a tall picture, as a phone screenshot of a tool's site would
 * be. No tool of the day has one, and a slide must show it whole.
 */
async function phonePicture(): Promise<string> {
	const block = (height: number, background: string) =>
		createElement("div", {
			style: { display: "flex", height, borderRadius: 28, background },
		});
	const page = createElement(
		"div",
		{
			style: {
				display: "flex",
				flexDirection: "column",
				gap: 36,
				width: "100%",
				height: "100%",
				padding: 56,
				background: "#f3f2ee",
				color: "#151515",
				fontSize: 60,
				fontWeight: 600,
				letterSpacing: "-0.03em",
				lineHeight: 1.1,
			},
		},
		"Example phone screenshot",
		block(560, "#2a62f5"),
		block(180, "#dcdad3"),
		block(180, "#dcdad3"),
		block(180, "#dcdad3"),
		block(140, "#151515")
	);
	const image = new ImageResponse(page, { ...PHONE, format: "png" });
	const bytes = Buffer.from(await image.arrayBuffer());
	return `data:image/png;base64,${bytes.toString("base64")}`;
}

/** Height over width: the larger, the taller the picture. */
function tallness(image: string | undefined): number {
	const size = sizeOf(image);
	return size ? size.height / size.width : 0;
}

async function write(folder: string, name: string, slides: Slide[]) {
	for (const format of FORMATS) {
		const started = performance.now();
		const pages = await renderCarousel(slides, format, { date: day });
		for (const [index, page] of pages.entries()) {
			const type = slides[index]?.type ?? "slide";
			const file = `${name}-${format}-${index + 1}-${type}.png`;
			writeFileSync(join(folder, file), page);
		}
		console.log(
			`${name} ${format}: ${pages.length} slides in ${Math.round(performance.now() - started)} ms`
		);
	}
}

const folder = resolve(process.argv[2] ?? "samples");
mkdirSync(folder, { recursive: true });

const [entries, stories] = await Promise.all([
	list<Entry>("/entries?sort=newest&limit=24"),
	list<Story>("/news?limit=20"),
]);
const day =
	process.argv[3] ??
	entries[0]?.publishedAt?.slice(0, 10) ??
	new Date().toISOString().slice(0, 10);

/** The first slides of a list that have a picture, as the pipeline picks. */
async function pictured<T extends Slide>(
	loading: Promise<T>[],
	count: number
): Promise<T[]> {
	const slides = await Promise.all(loading);
	return slides.filter(hasPicture).slice(0, count);
}

// The newest tools and stories of the day that have a picture.
const tools = await pictured(entries.slice(0, 8).map(toolSlide), 5);
const pool = await pictured(stories.slice(0, 12).map(newsSlide), 12);
// A full day, as a post picks it: the first tool leads, then the other
// tools, the stories and the end slide. There is no cover slide.
await write(folder, "day", pickSlides(tools, pool, { tools: 3, stories: 2 }));

// The hard cases, as one carousel: a lead tool with only a logo, pictures
// of other shapes than a cover (the longest name's is tall, a phone
// screenshot is very tall, the story's is the tallest of the day), very
// long names, a story with only its outlet's logo, and a tool with a
// Chinese name, with Japanese and Korean in its text. Two made-up tools
// borrow the cover of a real one, as no slide goes without a picture.
const tallStory = [...pool].sort(
	(a, b) => tallness(b.image) - tallness(a.image)
)[0];
const longest = [...entries].sort((a, b) => b.name.length - a.name.length)[0];
const first = tools.find((tool) => tool.logo) ?? tools[0];
const edge: Slide[] = [
	...(first ? [{ ...first, cover: undefined, points: undefined }] : []),
	...(longest ? [{ ...(await toolSlide(longest)), points: undefined }] : []),
	{
		type: "tool",
		kind: "mcp",
		name: "Supercalifragilisticexpialidocious-Downloader-3000 for Enterprise Teams",
		tagline:
			"A deliberately long tagline that keeps going well past what fits, to show how the slide clamps a line that a maker wrote without a limit in mind, and then some more.",
		points: [
			"A first point that is much longer than the seventy characters the template asks for, so it wraps and is cut",
			"A short point",
			"Another point of a usual length for a slide",
		],
		cover: tools[3]?.cover,
		link: "https://github.com/a-long-organisation-name/a-very-long-repository-name",
	},
	{
		type: "tool",
		kind: "tool",
		name: "Pocket Notes",
		tagline: "An example tool whose only picture is a phone screenshot.",
		points: ["The picture is shown whole", "It is as tall as the room allows"],
		cover: await phonePicture(),
		link: "https://example.com/pocket-notes",
	},
	...(tallStory ? [tallStory] : []),
	// Real data: a story without a picture of its own shows its outlet's logo.
	...pool.filter((story) => !story.image).slice(0, 1),
	{
		type: "tool",
		kind: "tool",
		name: "通义千问 Qwen",
		tagline: "阿里云推出的大语言模型，支持多轮对话、文案创作和逻辑推理。",
		points: [
			"日本語のテキストも表示できます",
			"한국어 텍스트도 표시됩니다",
			"Latin text stays in Geist",
		],
		cover: tools[4]?.cover,
		link: "https://example.com",
	},
	{
		type: "end",
		handle: "@updatenight",
		followLine: "Follow for the tools and news builders talk about, every day.",
	},
];
await write(folder, "edge", edge);

// The safety net: what a slide looks like if one arrives without a picture.
// The pipeline leaves such an item out, so a post should never show these.
const bare: Slide[] = [
	...(tools[0] ? [{ ...tools[0], cover: undefined, logo: undefined }] : []),
	...(pool[0] ? [{ ...pool[0], image: undefined, logo: undefined }] : []),
];
await write(folder, "bare", bare);
console.log(`Samples are in ${folder}`);
