"use client";

import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { StepPlayer } from "@updatenight/ui/components/step-player";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { SubscribeField } from "@/src/components/newsletter/subscribe-field";
import { type DiscoveryEntry, entryHref } from "@/src/lib/catalog-entry";

const KIND_LABEL: Record<string, string> = {
	tool: "Tool",
	skill: "Agent skill",
	mcp: "MCP server",
	"component-library": "Component library",
	component: "Component",
};

/** Seconds a picked entry stays up, and the intro, which has more to read. */
const ADVANCE_S = 7;
const INTRO_S = 10;
/** How many pictures the intro shows as a way into the slides after it. */
const INTRO_PICTURES = 4;

const onPlayer = (target: EventTarget) =>
	target instanceof Element && target.closest("[data-step-player]") !== null;

function picture(entry: DiscoveryEntry): string | undefined {
	return entry.ogImage ?? entry.screenshots?.[0];
}

/**
 * The top of the Directory: one frame that opens on the intro (the headline,
 * the count and the digest signup) and then turns through picked entries.
 * Only entries with a real picture belong here. All slides share one grid
 * cell, so the frame keeps the height of the tallest and slides fade.
 * `digest` is the public newsletter switch, read by the server page that
 * renders this: while it is off the intro has no signup.
 */
export function HomeSpotlight({
	digest,
	items,
	subtitle,
	total,
}: {
	digest: boolean;
	items: DiscoveryEntry[];
	subtitle: string;
	total?: number;
}) {
	const [index, setIndex] = useState(0);
	const [paused, setPaused] = useState(false);
	const count = items.length + 1;

	const slides: { id: string; node: ReactNode }[] = [
		{
			id: "intro",
			node: (
				<IntroSlide
					digest={digest}
					items={items}
					onPick={(i) => setIndex(i + 1)}
					subtitle={subtitle}
					total={total}
				/>
			),
		},
		...items.map((entry) => ({
			id: entry._id,
			node: <EntrySlide entry={entry} />,
		})),
	];

	return (
		// Reading a slide holds its clock: hover or focus on the frame, not on
		// the player, so pressing play is never held by its own hover.
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: only holds the rotation; the links, field and player inside are the interactive parts
		<section
			aria-label="Directory"
			aria-roledescription="carousel"
			className="mb-16 pt-6 sm:pt-8"
			onBlur={() => setPaused(false)}
			onFocus={(e) => setPaused(!onPlayer(e.target))}
			onPointerLeave={() => setPaused(false)}
			onPointerOver={(e) => setPaused(!onPlayer(e.target))}
		>
			<div className="grid grid-cols-1 overflow-hidden rounded-3xl bg-frame">
				{slides.map(({ id, node }, i) => (
					<div
						aria-hidden={i === index ? undefined : true}
						className={cn(
							"col-start-1 row-start-1 min-w-0 transition-opacity duration-500 ease-out motion-reduce:transition-none",
							i === index ? "opacity-100" : "pointer-events-none opacity-0"
						)}
						inert={i !== index}
						key={id}
					>
						{node}
					</div>
				))}
			</div>
			{count > 1 && (
				<StepPlayer
					className="mt-4"
					count={count}
					index={index}
					labelFor={(i) =>
						i === 0 ? "Show the intro" : `Show ${items[i - 1]?.name}`
					}
					onIndexChange={setIndex}
					pace={(i) => (i === 0 ? INTRO_S : ADVANCE_S)}
					paused={paused}
				/>
			)}
		</section>
	);
}

function IntroSlide({
	digest,
	items,
	onPick,
	subtitle,
	total,
}: {
	digest: boolean;
	items: DiscoveryEntry[];
	onPick: (index: number) => void;
	subtitle: string;
	total?: number;
}) {
	const pictures = items.slice(0, INTRO_PICTURES);
	return (
		<div className="grid h-full grid-cols-1 gap-6 p-6 sm:p-9 md:grid-cols-[minmax(0,7fr)_minmax(0,6fr)] md:gap-9">
			<div className="flex flex-col justify-center">
				<p className="inline-flex h-8 w-fit items-center gap-2 rounded-full bg-background/70 px-3.5 text-[13px] text-foreground/65">
					<span
						aria-hidden="true"
						className="size-2 rounded-full accent-drift"
					/>
					Directory
					{total ? (
						<>
							<span aria-hidden="true" className="text-foreground/25">
								/
							</span>
							{total.toLocaleString("en-US")} picks
						</>
					) : null}
				</p>
				<h1 className="mt-6 font-medium text-[36px] text-foreground leading-[1.02] tracking-[-0.04em] sm:text-[48px] lg:text-[56px]">
					Find your next <br className="hidden sm:block" />
					<em className="font-sans text-foreground/55 not-italic tracking-[-0.045em]">
						favourite tool.
					</em>
				</h1>
				<p className="mt-5 max-w-md text-[15px] text-foreground/60 leading-relaxed sm:text-base">
					{subtitle}
					{digest && " One short email a week with the best of them."}
				</p>
				{digest && (
					<SubscribeField
						className="mx-0"
						fieldClassName="bg-background"
						source="home-spotlight"
					/>
				)}
			</div>
			{pictures.length > 0 && (
				<ul className="grid grid-cols-2 gap-3 self-center">
					{pictures.map((entry, i) => {
						const src = picture(entry);
						return (
							<li key={entry._id}>
								<button
									className="group/pick relative block aspect-[40/21] w-full overflow-hidden rounded-2xl bg-background text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
									onClick={() => onPick(i)}
									type="button"
								>
									{src && (
										<Image
											alt=""
											className="object-cover object-top transition-transform duration-500 ease-out group-hover/pick:scale-[1.04]"
											fill
											priority
											sizes="(min-width: 768px) 22vw, 45vw"
											src={src}
										/>
									)}
									<span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pt-5 pb-2 font-medium text-[12.5px] text-white sm:pt-8 sm:pb-2.5 sm:text-[13px]">
										{entry.name}
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}

function EntrySlide({ entry }: { entry: DiscoveryEntry }) {
	const src = picture(entry);
	const meta = [KIND_LABEL[entry.kind], ...entry.categories.slice(0, 2)].filter(
		Boolean
	);
	return (
		<Link
			className="group/spot grid h-full grid-cols-1 outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]"
			href={entryHref(entry)}
		>
			<div className="order-2 flex flex-col p-6 sm:p-9 md:order-1">
				{entry.brand?.logo && (
					<EntryLogoTile
						className="mb-6 size-14 rounded-2xl"
						logo={entry.brand.logo}
						name={entry.name}
					/>
				)}
				<p className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
					Spotlight
				</p>
				<h2 className="mt-2 font-medium text-[30px] text-foreground leading-[1.04] tracking-[-0.035em] sm:text-[40px]">
					{entry.name}
				</h2>
				<p className="mt-4 line-clamp-3 max-w-sm text-[15px] text-foreground/65 leading-relaxed">
					{entry.tagline}
				</p>
				<div className="mt-auto flex items-center justify-between gap-4 pt-8">
					<p className="truncate text-[13px] text-foreground/45">
						{meta.join("  ·  ")}
					</p>
					<span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 font-medium text-[13.5px] text-background">
						Open
						<ArrowUpRight aria-hidden="true" className="size-4" />
					</span>
				</div>
			</div>
			<div className="relative order-1 aspect-[40/21] overflow-hidden md:order-2 md:aspect-auto md:min-h-[440px]">
				{src && (
					<Image
						alt=""
						className="object-cover object-top transition-transform duration-700 ease-out group-hover/spot:scale-[1.015]"
						fill
						sizes="(min-width: 768px) 60vw, 100vw"
						src={src}
					/>
				)}
			</div>
		</Link>
	);
}
