import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Badge } from "@updatenight/ui/components/badge";
import { SavePopover } from "@/components/save-popover";
import { usePreview } from "@/components/entry-preview-dialog";
import type { DiscoveryEntry } from "@/components/discovery-types";

function EntryBadges({ entry }: { entry: DiscoveryEntry }) {
	if (entry.sponsored) {
		return (
			<div className="absolute left-2 top-2 rounded bg-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold text-foreground/70 ring-1 ring-foreground/20">
				Sponsored
			</div>
		);
	}
	if (entry.featured) {
		return (
			<div className="absolute left-2 top-2 rounded bg-foreground px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-background">
				Pick
			</div>
		);
	}
	return null;
}

// Carousel card — fixed width, used in horizontal scroll rows
export function DiscoveryCard({ entry, rank }: { entry: DiscoveryEntry; rank?: number }) {
	const openPreview = usePreview();
	const handleClick = openPreview
		? (e: React.MouseEvent) => { e.preventDefault(); openPreview(entry); }
		: undefined;
	const [imgError, setImgError] = useState(false);

	return (
		<div className="group/card relative w-96 flex-shrink-0">
			{rank !== undefined && (
				<div
					className="pointer-events-none absolute bottom-10 -left-1 z-10 select-none font-black text-8xl leading-none text-foreground"
					style={{ WebkitTextStroke: "2px currentColor", color: "transparent" }}
				>
					{rank}
				</div>
			)}
			<div className="relative mb-3 aspect-video overflow-hidden rounded-xl p-[3px] transition-colors group-hover/card:bg-foreground/10">
				{entry.ogImage && !imgError && (
					<img
						alt=""
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 h-full w-full scale-105 rounded-xl object-cover opacity-0 blur-md saturate-200 transition-opacity duration-500 group-hover/card:opacity-100"
						src={entry.ogImage}
					/>
				)}
				<div className="relative h-full w-full overflow-hidden rounded-lg bg-foreground/5">
					<Link
						className="block h-full w-full"
						onClick={handleClick}
						params={{ slug: entry.slug }}
						to={`/${entry.kind}s/$slug` as "/tools/$slug"}
					>
						{entry.ogImage && !imgError ? (
							<img
								alt={entry.name}
								className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
								height={216}
								onError={() => setImgError(true)}
								src={entry.ogImage}
								width={384}
							/>
						) : (
							<div className="flex h-full w-full items-center justify-center px-4 font-bold text-2xl text-foreground/20 text-center leading-tight">
								{entry.name}
							</div>
						)}
						<EntryBadges entry={entry} />
					</Link>
					<div className="absolute right-2 bottom-2">
						<SavePopover entryId={entry._id} name={entry.name} ogImage={entry.ogImage} />
					</div>
				</div>
			</div>
			<Link
				className="block"
				onClick={handleClick}
				params={{ slug: entry.slug }}
				to={`/${entry.kind}s/$slug` as "/tools/$slug"}
			>
				<div className="truncate font-semibold text-base text-foreground transition-colors group-hover/card:text-foreground/70">
					{entry.name}
				</div>
				{entry.brand && (
					<div className="mt-0.5 flex items-center gap-1 text-foreground/40 text-xs">
						{entry.brand.logo && (
							<img alt="" aria-hidden="true" className="size-3 rounded-full object-cover" src={entry.brand.logo} />
						)}
						<span>{entry.brand.name}</span>
					</div>
				)}
				<div className="mt-1 line-clamp-2 text-foreground/50 text-sm leading-relaxed">
					{entry.tagline}
				</div>
			</Link>
		</div>
	);
}

// Grid card — fills cell, used in grid and masonry layouts
export function GridCard({ entry, tall }: { entry: DiscoveryEntry; tall?: boolean }) {
	const openPreview = usePreview();
	const handleClick = openPreview
		? (e: React.MouseEvent) => { e.preventDefault(); openPreview(entry); }
		: undefined;
	const [imgError, setImgError] = useState(false);

	return (
		<div className="group/card">
			<div className="relative mb-3 aspect-video overflow-hidden rounded-xl p-[3px] transition-colors group-hover/card:bg-foreground/10">
				{entry.ogImage && !imgError && (
					<img
						alt=""
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 h-full w-full scale-105 rounded-xl object-cover opacity-0 blur-md saturate-200 transition-opacity duration-500 group-hover/card:opacity-100"
						src={entry.ogImage}
					/>
				)}
				<div className="relative h-full w-full overflow-hidden rounded-lg bg-foreground/5">
					<Link
						className="block h-full w-full"
						onClick={handleClick}
						params={{ slug: entry.slug }}
						to={`/${entry.kind}s/$slug` as "/tools/$slug"}
					>
						{entry.ogImage && !imgError ? (
							<img
								alt={entry.name}
								className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
								height={180}
								onError={() => setImgError(true)}
								src={entry.ogImage}
								width={320}
							/>
						) : (
							<div className="flex h-full w-full items-center justify-center px-4 font-bold text-2xl text-foreground/20 text-center leading-tight">
								{entry.name}
							</div>
						)}
						<EntryBadges entry={entry} />
					</Link>
					<div className="absolute right-2 bottom-2">
						<SavePopover entryId={entry._id} name={entry.name} ogImage={entry.ogImage} />
					</div>
				</div>
			</div>
			<Link
				className="block"
				onClick={handleClick}
				params={{ slug: entry.slug }}
				to={`/${entry.kind}s/$slug` as "/tools/$slug"}
			>
				<div className="truncate font-semibold text-base text-foreground transition-colors group-hover/card:text-foreground/70">
					{entry.name}
				</div>
				{entry.brand && (
					<div className="mt-0.5 flex items-center gap-1 text-foreground/40 text-xs">
						{entry.brand.logo && (
							<img alt="" aria-hidden="true" className="size-3 rounded-full object-cover" src={entry.brand.logo} />
						)}
						<span>{entry.brand.name}</span>
					</div>
				)}
				<div className={`mt-1 text-foreground/50 text-sm leading-relaxed ${tall ? "line-clamp-4" : "line-clamp-2"}`}>
					{entry.tagline}
				</div>
			</Link>
		</div>
	);
}

// List item — compact horizontal row
export function ListItem({ entry }: { entry: DiscoveryEntry }) {
	const openPreview = usePreview();
	const handleClick = openPreview
		? (e: React.MouseEvent) => { e.preventDefault(); openPreview(entry); }
		: undefined;
	const [imgError, setImgError] = useState(false);

	return (
		<div className="group/card flex items-center gap-4 py-3">
			<Link
				className="relative h-14 w-24 flex-shrink-0 overflow-hidden rounded bg-foreground/5"
				onClick={handleClick}
				params={{ slug: entry.slug }}
				to={`/${entry.kind}s/$slug` as "/tools/$slug"}
			>
				{entry.ogImage && !imgError ? (
					<img
						alt={entry.name}
						className="h-full w-full object-cover"
						height={56}
						onError={() => setImgError(true)}
						src={entry.ogImage}
						width={96}
					/>
				) : (
					<div className="flex h-full w-full items-center justify-center px-1 font-bold text-[10px] text-foreground/20 text-center leading-tight">
						{entry.name}
					</div>
				)}
			</Link>
			<Link
				className="min-w-0 flex-1"
				onClick={handleClick}
				params={{ slug: entry.slug }}
				to={`/${entry.kind}s/$slug` as "/tools/$slug"}
			>
				<div className="truncate font-semibold text-sm text-foreground transition-colors group-hover/card:text-foreground/70">
					{entry.name}
				</div>
				<div className="mt-0.5 line-clamp-2 text-foreground/50 text-xs leading-relaxed">
					{entry.tagline}
				</div>
			</Link>
			<div className="flex flex-shrink-0 items-center gap-2">
				<Badge className="rounded text-[10px] capitalize" variant="outline">
					{entry.kind}
				</Badge>
				<div>
					<SavePopover entryId={entry._id} name={entry.name} />
				</div>
			</div>
		</div>
	);
}
