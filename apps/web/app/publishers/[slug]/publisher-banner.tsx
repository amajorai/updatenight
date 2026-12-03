import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import type { NewsStory } from "@/src/components/news/news-card";
import { serverFetch } from "@/src/lib/server-api";

/** Rows of pictures in the collage. */
const ROWS = 3;
/** Fewest tiles in one copy of a row, so a row is wider than the banner. */
const MIN_ROW_TILES = 12;
/** Below this many distinct pictures the collage repeats itself too much. */
const MIN_PICTURES = 6;
/** The API answers at most this many stories in one page. */
const MAX_STORIES = 200;
/** Seconds one tile takes to pass, so long rows do not race. */
const SECONDS_PER_TILE = 6;
/** Each row drifts at its own pace, so the rows never line up. */
const ROW_PACE = [1, 1.35, 0.85] as const;

interface Publisher {
	logo?: string;
	name: string;
	slug: string;
}

interface Tile {
	id: string;
	src: string;
}

/** Every story picture of a publisher, newest first; none when the API fails. */
async function storyPictures(slug: string): Promise<string[]> {
	try {
		const page = await serverFetch<{ items: NewsStory[] }>(
			`/api/brands/${encodeURIComponent(slug)}/news?limit=${MAX_STORIES}&page=1`
		);
		return page.items.flatMap((story) => (story.image ? [story.image] : []));
	} catch {
		return [];
	}
}

/**
 * Splits the pictures into rows. With few pictures each row is the whole set
 * from another starting point, repeated until the row is wide enough; with
 * many, the pictures are dealt out so no picture shows twice at once.
 */
export function collageRows(pictures: string[]): Tile[][] {
	const count = pictures.length;
	const rows: Tile[][] = [];
	for (let row = 0; row < ROWS; row++) {
		const sources: string[] = [];
		if (count >= ROWS * MIN_ROW_TILES) {
			for (let i = row; i < count; i += ROWS) {
				sources.push(pictures[i] as string);
			}
		} else {
			const start = Math.floor((row * count) / ROWS);
			const length = Math.max(MIN_ROW_TILES, count);
			for (let i = 0; i < length; i++) {
				sources.push(pictures[(start + i) % count] as string);
			}
		}
		rows.push(sources.map((src, i) => ({ id: `${row}-${i}`, src })));
	}
	return rows;
}

/** The banner frame every state of the banner shares. */
function Frame({ children }: { children: ReactNode }) {
	return (
		<div className="publisher-collage relative flex h-44 items-center justify-center overflow-hidden rounded-3xl bg-frame sm:h-60">
			{children}
		</div>
	);
}

function Logo({ publisher }: { publisher: Publisher }) {
	return (
		<EntryLogoTile
			className="relative size-20 rounded-[22px] font-display text-4xl shadow-[0_1px_2px_rgb(0_0_0/0.08),0_12px_28px_-10px_rgb(0_0_0/0.35)] sm:size-24"
			logo={publisher.logo}
			name={publisher.name}
		/>
	);
}

/** The banner before the stories load, or for a publisher with few pictures. */
export function LogoBanner({ publisher }: { publisher: Publisher }) {
	return (
		<Frame>
			{publisher.logo && (
				// biome-ignore lint/performance/noImgElement lint/correctness/useImageSize: decorative blurred banner from external logo URL
				<img
					alt=""
					aria-hidden="true"
					className="absolute inset-0 h-full w-full scale-150 object-cover opacity-30 blur-3xl saturate-150 dark:opacity-25"
					src={publisher.logo}
				/>
			)}
			<Logo publisher={publisher} />
		</Frame>
	);
}

function CollageRow({ index, tiles }: { index: number; tiles: Tile[] }) {
	const duration = tiles.length * SECONDS_PER_TILE * (ROW_PACE[index] ?? 1);
	const style = {
		"--collage-duration": `${duration}s`,
		// A negative delay starts each row part way through its loop.
		"--collage-delay": `${-(duration * index) / ROWS}s`,
	} as CSSProperties;
	return (
		<div className="min-h-0 flex-1 overflow-visible">
			<div
				className="publisher-collage-row flex h-full w-max gap-1.5 sm:gap-2"
				style={style}
			>
				{/* The row twice over: moving it by half its width loops it. */}
				{(["a", "b"] as const).map((copy) => (
					<div className="flex h-full gap-1.5 sm:gap-2" key={copy}>
						{tiles.map((tile) => (
							<div
								className="relative aspect-[16/10] h-full shrink-0 overflow-hidden rounded-xl bg-foreground/5 sm:rounded-2xl"
								key={`${copy}-${tile.id}`}
							>
								<Image
									alt=""
									className="object-cover"
									fill
									sizes="(min-width: 640px) 200px, 140px"
									src={tile.src}
								/>
							</div>
						))}
					</div>
				))}
			</div>
		</div>
	);
}

/**
 * The top of a publisher profile: every picture of its stories (or of its
 * tools, when it has no stories) in rows drifting left to right forever,
 * with the publisher's logo on top. Few pictures fall back to the logo.
 */
export async function PublisherBanner({
	entryPictures,
	publisher,
	stories,
}: {
	/** Cover pictures of the publisher's tools, the fallback for stories. */
	entryPictures: string[];
	publisher: Publisher;
	/** The publisher's published stories, as its profile counts them. */
	stories: number;
}) {
	const fromStories = stories > 0 ? await storyPictures(publisher.slug) : [];
	const pictures = [...new Set([...fromStories, ...entryPictures])];
	if (pictures.length < MIN_PICTURES) {
		return <LogoBanner publisher={publisher} />;
	}
	return (
		<Frame>
			<div
				aria-hidden="true"
				className="absolute inset-0 flex flex-col gap-1.5 py-1.5 [mask-image:linear-gradient(90deg,transparent,black_7%,black_93%,transparent)] sm:gap-2 sm:py-2"
			>
				{collageRows(pictures).map((tiles, index) => (
					<CollageRow index={index} key={tiles[0]?.id ?? index} tiles={tiles} />
				))}
			</div>
			{/* A soft pool of the frame colour under the logo, so it reads first. */}
			<div
				aria-hidden="true"
				className="absolute inset-0 bg-[radial-gradient(closest-side_at_50%_50%,var(--color-frame)_0%,color-mix(in_oklab,var(--color-frame)_55%,transparent)_45%,transparent_100%)] bg-center bg-no-repeat [background-size:320px_240px]"
			/>
			<Logo publisher={publisher} />
		</Frame>
	);
}
