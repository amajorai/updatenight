"use client";

import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { StepPlayer } from "@updatenight/ui/components/step-player";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { SubscribeField } from "@/src/components/newsletter/subscribe-field";
import { useSwipeTurn } from "@/src/hooks/use-swipe-turn";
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

/** The intro has more to read than an entry. */
export const spotlightPace = (index: number) =>
	index === 0 ? INTRO_S : ADVANCE_S;

/** Every slide is an entry, so each stays up as long. */
export const entryPace = () => ADVANCE_S;

const onPlayer = (target: EventTarget) =>
	target instanceof Element && target.closest("[data-step-player]") !== null;

export function spotlightPicture(entry: DiscoveryEntry): string | undefined {
	return entry.ogImage ?? entry.screenshots?.[0];
}

/**
 * The carousel at the top of a page: one frame whose slides share one grid
 * cell, so the frame keeps the height of the tallest and slides fade, with
 * the step player under it. Reading a slide holds its clock. The Directory
 * and the feed's welcome banner both use it, so they turn the same way.
 */
export function SpotlightCarousel({
	children,
	className,
	frameClassName,
	header,
	index,
	label,
	labelFor,
	onIndexChange,
	pace,
	slides,
	slidesClassName,
}: {
	/** Drawn over the frame, above every slide, such as a close button. */
	children?: ReactNode;
	className?: string;
	frameClassName?: string;
	/** Fixed at the top of the frame, above the slides, while they turn. */
	header?: ReactNode;
	index: number;
	label: string;
	labelFor: (index: number) => string;
	onIndexChange: (index: number) => void;
	/** Seconds slide `index` stays up. */
	pace: (index: number) => number;
	slides: { id: string; node: ReactNode }[];
	/** Wraps the slides, such as an inset tile under a header. */
	slidesClassName?: string;
}) {
	const [paused, setPaused] = useState(false);
	const count = slides.length;
	const swipe = useSwipeTurn((step) =>
		onIndexChange((index + step + count) % count)
	);
	return (
		// Reading a slide holds its clock: hover or focus on the frame, not on
		// the player, so pressing play is never held by its own hover.
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: only holds the rotation; the links, field and player inside are the interactive parts
		<section
			aria-label={label}
			aria-roledescription="carousel"
			className={className}
			onBlur={() => setPaused(false)}
			onFocus={(e) => setPaused(!onPlayer(e.target))}
			onPointerLeave={() => setPaused(false)}
			onPointerOver={(e) => setPaused(!onPlayer(e.target))}
		>
			<div
				className={cn(
					"relative overflow-hidden rounded-3xl bg-frame",
					frameClassName
				)}
			>
				{header}
				{/* Drag or swipe the slides sideways to turn them. */}
				<div
					className={cn(
						"relative grid grid-cols-1 overflow-hidden",
						count > 1 && "touch-pan-y",
						swipe.dragging && "cursor-grabbing select-none",
						slidesClassName
					)}
					{...(count > 1 ? swipe.handlers : {})}
				>
					{slides.map(({ id, node }, i) => (
						<div
							aria-hidden={i === index ? undefined : true}
							className={cn(
								"col-start-1 row-start-1 min-w-0 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none",
								swipe.dragging && "transition-none",
								i === index ? "opacity-100" : "pointer-events-none opacity-0"
							)}
							inert={i !== index}
							key={id}
							style={
								swipe.offset
									? { transform: `translateX(${swipe.offset}px)` }
									: undefined
							}
						>
							{node}
						</div>
					))}
				</div>
				{children}
			</div>
			{slides.length > 1 && (
				<StepPlayer
					className="mt-4"
					count={slides.length}
					index={index}
					labelFor={labelFor}
					onIndexChange={onIndexChange}
					pace={pace}
					paused={paused}
				/>
			)}
		</section>
	);
}

/**
 * The top of the Directory: the intro (the headline, the count and the digest
 * signup), then picked entries. Only entries with a real picture belong here.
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
	return (
		<SpotlightCarousel
			className="mb-12 pt-2 sm:mb-16 sm:pt-8"
			frameClassName="-mx-4 rounded-none sm:mx-0 sm:rounded-3xl"
			index={index}
			label="Directory"
			labelFor={(i) =>
				i === 0 ? "Show the intro" : `Show ${items[i - 1]?.name}`
			}
			onIndexChange={setIndex}
			pace={spotlightPace}
			slides={[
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
			]}
		/>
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
				<h1 className="mt-6 font-display font-normal text-[44px] text-foreground leading-[0.98] tracking-[-0.02em] sm:text-[60px] lg:text-[68px]">
					Find your next <br className="hidden sm:block" />
					<span className="whitespace-nowrap text-foreground/55">
						favourite tool.
					</span>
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
						const src = spotlightPicture(entry);
						return (
							<li key={entry._id}>
								<button
									className="group/pick block w-full overflow-hidden rounded-2xl bg-background text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
									onClick={() => onPick(i)}
									type="button"
								>
									{/* The name stands under the picture, never on it: a
									    tool's picture has words of its own. */}
									<span className="relative block aspect-[40/21] overflow-hidden">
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
									</span>
									<span className="block truncate px-3 py-2 font-medium text-[12.5px] text-foreground/75 transition-colors group-hover/pick:text-foreground sm:text-[13px]">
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

/** One picked entry on the Directory: its logo, name, tagline and a big picture. */
function EntrySlide({ entry }: { entry: DiscoveryEntry }) {
	const src = spotlightPicture(entry);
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
				<h2 className="mt-2 font-display font-normal text-[40px] text-foreground leading-none tracking-[-0.01em] sm:text-[52px]">
					{entry.name}
				</h2>
				<p className="mt-4 line-clamp-3 max-w-sm text-[15px] text-foreground/65 leading-relaxed">
					{entry.tagline}
				</p>
				<div className="mt-auto flex items-center justify-between gap-4 pt-8">
					<p className="truncate text-[13px] text-foreground/45">
						{meta.join("  ·  ")}
					</p>
					<OpenPill />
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

function OpenPill() {
	return (
		<span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 font-medium text-[13.5px] text-background">
			Open
			{/* A page of this site, so a plain arrow: up-right means another site. */}
			<ArrowRight aria-hidden="true" className="size-4" />
		</span>
	);
}

/**
 * One picked entry in a narrow column such as the feed's. The picture is
 * shown whole, never cut to fit, since a tool's picture is drawn for one
 * shape. It is laid out by the frame's width (it needs an @container around
 * it): in a wide frame the words sit beside the picture; in a narrow one a
 * short row of words leads and the picture follows, so the frame stays low.
 */
export function ColumnEntrySlide({
	entry,
	priority = false,
}: {
	entry: DiscoveryEntry;
	/** Load the picture first: the slide that shows when the page opens. */
	priority?: boolean;
}) {
	const src = spotlightPicture(entry);
	const meta = [KIND_LABEL[entry.kind], entry.categories[0]].filter(Boolean);
	const logo = entry.brand?.logo;
	return (
		<Link
			className="group/spot flex h-full @[34rem]:flex-row flex-col @[34rem]:items-center @[34rem]:gap-7 @[34rem]:p-7 outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
			href={entryHref(entry)}
		>
			<div className="relative order-2 @[34rem]:m-0 mx-3 mb-3 aspect-[40/21] @[34rem]:w-[54%] shrink-0 overflow-hidden @[34rem]:rounded-2xl rounded-xl bg-background">
				{src && (
					<Image
						alt=""
						className="object-cover object-top transition-transform duration-700 ease-out group-hover/spot:scale-[1.02]"
						fill
						priority={priority}
						sizes="(min-width: 640px) 360px, 100vw"
						src={src}
					/>
				)}
			</div>

			{/* A wide frame: the words beside the picture. */}
			<div className="@[34rem]:flex hidden min-w-0 flex-1 flex-col self-stretch">
				<div className="flex items-center gap-3">
					{logo && (
						<EntryLogoTile
							className="size-10 rounded-xl"
							logo={logo}
							name={entry.name}
						/>
					)}
					<p className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
						Spotlight
					</p>
				</div>
				<h2 className="mt-4 line-clamp-2 font-display font-normal text-[32px] text-foreground leading-none tracking-[-0.01em]">
					{entry.name}
				</h2>
				<p className="mt-2.5 line-clamp-3 text-[14.5px] text-foreground/65 leading-relaxed">
					{entry.tagline}
				</p>
				<div className="mt-auto flex items-center justify-between gap-3 pt-5">
					<p className="truncate text-[13px] text-foreground/45">
						{meta.join("  ·  ")}
					</p>
					<OpenPill />
				</div>
			</div>

			{/* A narrow frame: one row over the picture. Its right end stays
			    free for a control that the frame may carry in that corner, so
			    nothing lies on the picture. */}
			<div className="flex @[34rem]:hidden min-w-0 flex-1 items-center gap-3 py-3.5 pr-16 pl-4">
				{logo && (
					<EntryLogoTile
						className="size-10 shrink-0 rounded-xl"
						logo={logo}
						name={entry.name}
					/>
				)}
				<div className="min-w-0 flex-1">
					<h2 className="truncate font-medium text-[16px] text-foreground leading-tight tracking-[-0.01em]">
						{entry.name}
					</h2>
					<p className="mt-0.5 truncate text-[13.5px] text-foreground/60">
						{entry.tagline}
					</p>
				</div>
			</div>
		</Link>
	);
}
