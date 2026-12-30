// Pieces of the new tab page that the feed and the search results share.

import { type ReactNode, useEffect, useState } from "react";
import type { FeedEntry, FeedStory } from "@/lib/newtab-feed";
import { timeAgo } from "@/lib/time-ago";
import type { LinkRow } from "../popup/views/LinkRows";

/** What a part that could not load says: what is wrong, and what helps. */
export function failure(what: string): string {
	return navigator.onLine
		? `${what} could not load.`
		: `You are offline. ${what} will show here when you are back online.`;
}

/**
 * Goes up each time the network comes back. As the key of a list, it draws the
 * list anew, so pictures that could not load offline are asked for again.
 */
export function useBackOnline(): number {
	const [times, setTimes] = useState(0);
	useEffect(() => {
		const onOnline = () => setTimes((n) => n + 1);
		window.addEventListener("online", onOnline);
		return () => window.removeEventListener("online", onOnline);
	}, []);
	return times;
}

export function Section({
	id,
	title,
	link,
	busy = false,
	children,
}: {
	id: string;
	title: string;
	link?: { href: string; label: string };
	busy?: boolean;
	children: ReactNode;
}) {
	return (
		<section className="nt-section" aria-labelledby={id} aria-busy={busy}>
			<div className="nt-section-head">
				<h2 id={id}>{title}</h2>
				{link && <a href={link.href}>{link.label}</a>}
			</div>
			{children}
		</section>
	);
}

export function entryRow(entry: FeedEntry): LinkRow {
	return {
		id: entry.id,
		href: entry.url,
		title: entry.name,
		meta: entry.tagline,
		cover: entry.image,
		logo: entry.logo,
	};
}

function Story({ story, lead }: { story: FeedStory; lead: boolean }) {
	// The address that failed, not a yes or no: a refresh may bring another picture.
	const [broken, setBroken] = useState<string | null>(null);
	const picture = story.image === broken ? null : story.image;
	return (
		<li>
			<a className={`nt-story ${lead ? "is-lead" : ""}`} href={story.url} rel="noreferrer">
				<div className="nt-story-text">
					<h3 className="nt-story-title">{story.title}</h3>
					{lead && story.summary && <span className="nt-story-summary">{story.summary}</span>}
					<span className="nt-story-meta">
						{[story.source, timeAgo(story.postedAt)].filter(Boolean).join(" · ")}
					</span>
				</div>
				{picture && (
					<img
						className="nt-story-picture"
						src={picture}
						alt=""
						decoding="async"
						referrerPolicy="no-referrer"
						onError={() => setBroken(picture)}
					/>
				)}
			</a>
		</li>
	);
}

/** `lead`: the first story large, with its summary. */
export function Stories({ stories, lead = false }: { stories: FeedStory[]; lead?: boolean }) {
	return (
		<ul className="nt-stories">
			{stories.map((story, index) => (
				<Story key={story.id} story={story} lead={lead && index === 0} />
			))}
		</ul>
	);
}

/** Empty shapes in the size of what is coming, so nothing jumps when it does. */
export function StoriesSkeleton({ count, lead = false }: { count: number; lead?: boolean }) {
	return (
		<div className="nt-stories" role="status" aria-label="Loading news">
			{Array.from({ length: count }, (_, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: fixed shapes, never reordered
				<div key={index} className={`nt-story ${lead && index === 0 ? "is-lead" : ""}`} aria-hidden="true">
					<div className="nt-story-text">
						<span className="nt-bone" />
						<span className="nt-bone is-short" />
					</div>
					<span className="nt-story-picture" />
				</div>
			))}
		</div>
	);
}

export function RowsSkeleton({ count, label }: { count: number; label: string }) {
	return (
		<div className="lib-list" role="status" aria-label={label}>
			{Array.from({ length: count }, (_, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: fixed shapes, never reordered
				<div key={index} className="lib-item" aria-hidden="true">
					<span className="sv-thumb" />
					<span className="lib-text">
						<span className="nt-bone" />
						<span className="nt-bone is-short" />
					</span>
				</div>
			))}
		</div>
	);
}
