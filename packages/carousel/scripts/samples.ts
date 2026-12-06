// Draws sample carousels from Update Night's public API, so the template
// can be checked by eye with a real day:
//   bun scripts/samples.ts [output folder] [YYYY-MM-DD]
// It writes one PNG per slide and format. Every tool and story slide has a
// picture, as in a real post: an item without one is left out. The "edge"
// set has the hard cases (a tool with only a logo, very long names, other
// scripts) and the "bare" set the safety net, a slide without a picture.

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
	type CarouselFormat,
	compact,
	hasPicture,
	loadImage,
	type NewsSlide,
	renderCarousel,
	type Slide,
	type ToolSlide,
} from "../src/index";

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
	return {
		type: "news",
		title: story.title,
		summary: story.summary,
		whyItMatters: story.whyItMatters,
		image: await loadImage(story.image),
		sourceName: story.sourceName,
		sourceUrl: story.sourceUrl,
		category: story.category,
		postedAt: story.postedAt,
	};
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
const news = await pictured(stories.slice(0, 8).map(newsSlide), 2);
// A full day: the first tool leads, then the other tools, the stories and
// the end slide. There is no cover slide.
const full: Slide[] = [...tools.slice(0, 3), ...news, { type: "end" }];
await write(folder, "day", full);

// The hard cases, as one carousel: a lead tool with only a logo, very long
// names, a story with nothing but its title and picture, and a tool with a
// Chinese name, with Japanese and Korean in its text. The two made-up tools
// borrow the cover of a real one, as no slide goes without a picture.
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
	...(news[0] ? [{ ...news[0], points: undefined }] : []),
	...(news[1]
		? [
				{
					type: "news" as const,
					title: news[1].title,
					image: news[1].image,
				},
			]
		: []),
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
	...(news[0] ? [{ ...news[0], image: undefined }] : []),
];
await write(folder, "bare", bare);
console.log(`Samples are in ${folder}`);
