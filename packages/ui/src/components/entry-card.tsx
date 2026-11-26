"use client";

import type { Entry } from "@updatenight/types";
import {
	getComponentLibraryHref,
	getComponentPageHref,
} from "@updatenight/types/component-library";
import { useState } from "react";
import { cn } from "../lib/utils";
import { PricingBadge } from "./pricing-badge";
import { Tag } from "./tag";

interface Publisher {
	logo?: string;
	name: string;
	slug: string;
}

interface EntryCardProps {
	className?: string;
	entry: Pick<
		Entry,
		| "_id"
		| "kind"
		| "slug"
		| "name"
		| "tagline"
		| "pricing"
		| "categories"
		| "ogImage"
		| "screenshots"
		| "sponsored"
		| "featured"
		| "componentLibrarySlug"
		| "componentSlug"
	>;
	href?: string;
	publisher?: Publisher;
}

export function EntryCard({
	entry,
	className,
	href,
	publisher,
}: EntryCardProps) {
	const cardHref = href ?? resolveEntryHref(entry);
	const baseImg = entry.ogImage ?? entry.screenshots?.[0];
	const hoverImg =
		entry.ogImage && entry.screenshots?.[0] ? entry.screenshots[0] : undefined;
	const [imgError, setImgError] = useState(false);

	return (
		<a
			className={cn(
				"group block overflow-hidden rounded-md bg-foreground/5 transition-colors hover:bg-foreground/8",
				entry.sponsored && "ring-1 ring-primary/40",
				className
			)}
			href={cardHref}
		>
			<div className="relative aspect-video w-full overflow-hidden rounded-t-md p-[3px] transition-colors group-hover:bg-foreground/10">
				{baseImg && !imgError && (
					<img
						alt=""
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 h-full w-full scale-105 rounded-t-md object-cover opacity-0 blur-md saturate-200 transition-opacity duration-500 group-hover:opacity-100"
						height={180}
						src={baseImg}
						width={320}
					/>
				)}
				<div className="relative h-full w-full overflow-hidden rounded-[5px] bg-foreground/5">
					{baseImg && !imgError ? (
						<>
							{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: onError is a load error handler, not a user interaction */}
							<img
								alt={entry.name}
								className={cn(
									"absolute inset-0 h-full w-full object-cover",
									hoverImg &&
										"transition-opacity duration-300 group-hover:opacity-0"
								)}
								height={180}
								onError={() => setImgError(true)}
								src={baseImg}
								width={320}
							/>
							{hoverImg && (
								<img
									alt={`${entry.name} screenshot`}
									className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
									height={180}
									src={hoverImg}
									width={320}
								/>
							)}
						</>
					) : (
						<div className="flex h-full w-full items-center justify-center px-4 text-center font-bold text-2xl text-foreground/20 leading-tight">
							{entry.name}
						</div>
					)}
				</div>
			</div>
			<div className="p-4">
				<div className="mb-2 flex items-start justify-between gap-2">
					<span className="font-medium text-foreground text-sm leading-tight transition-colors group-hover:text-foreground/70">
						{entry.name}
					</span>
					<PricingBadge pricing={entry.pricing} />
				</div>
				<p className="mb-3 line-clamp-2 text-foreground/60 text-xs leading-relaxed">
					{entry.tagline}
				</p>
				<div className="flex items-center justify-between gap-2">
					{entry.categories.length > 0 && (
						<div className="flex flex-wrap gap-1">
							{entry.categories.slice(0, 3).map((cat) => (
								<Tag key={cat} label={cat} />
							))}
						</div>
					)}
					{publisher && (
						<a
							className="ml-auto flex shrink-0 items-center gap-1 text-foreground/40 text-xs transition-colors hover:text-foreground/70"
							href={`/publishers/${publisher.slug}`}
							onClick={(e) => e.stopPropagation()}
						>
							{publisher.logo ? (
								<img
									alt={publisher.name}
									className="size-3.5 rounded-full object-cover"
									height={14}
									src={publisher.logo}
									width={14}
								/>
							) : (
								<span className="flex size-3.5 items-center justify-center rounded-full bg-foreground/10 font-medium text-[9px]">
									{publisher.name[0]}
								</span>
							)}
							<span>{publisher.name}</span>
						</a>
					)}
				</div>
			</div>
		</a>
	);
}

function resolveEntryHref(
	entry: Pick<Entry, "kind" | "slug" | "componentLibrarySlug" | "componentSlug">
): string {
	switch (entry.kind) {
		case "component-library":
			return getComponentLibraryHref(entry.slug);
		case "component":
			return entry.componentLibrarySlug && entry.componentSlug
				? getComponentPageHref(entry.componentLibrarySlug, entry.componentSlug)
				: "/libraries";
		case "tool":
			return `/tools/${entry.slug}`;
		case "skill":
			return `/skills/${entry.slug}`;
		case "mcp":
			return `/mcp/${entry.slug}`;
		default: {
			const exhaustiveKind: never = entry.kind;
			return exhaustiveKind;
		}
	}
}
