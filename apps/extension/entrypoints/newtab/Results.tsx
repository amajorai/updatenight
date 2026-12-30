import { useEffect, useState } from "react";
import { searchEntries, searchNews } from "@/lib/api";
import { WEB_BASE } from "@/lib/config";
import { type FeedEntry, type FeedStory, foundSummary, toEntries, toFoundStories, within } from "@/lib/newtab-feed";
import { saveTypeLabel, typeFromEntryKind } from "@/lib/page-meta";
import { LinkRows } from "../popup/views/LinkRows";
import { LoadError } from "../popup/views/LoadError";
import { entryRow, failure, RowsSkeleton, Section, Stories, StoriesSkeleton } from "./parts";

const ENTRY_COUNT = 8;
const STORY_COUNT = 6;

/** Null: that half of the search failed. */
interface Found {
	entries: FeedEntry[] | null;
	stories: FeedStory[] | null;
}

function resultRow(entry: FeedEntry) {
	const kind = saveTypeLabel(typeFromEntryKind(entry.kind) ?? "tool");
	return { ...entryRow(entry), meta: `${kind} · ${entry.tagline}` };
}

function summary(found: Found | null): string {
	if (!found) return "Searching";
	return foundSummary(found.entries?.length ?? null, found.stories?.length ?? null);
}

/** What the directory and the news have for these words. */
export function Results({ q }: { q: string }) {
	const [found, setFound] = useState<Found | null>(null);
	const [attempt, setAttempt] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt asks again with the same words
	useEffect(() => {
		let current = true;
		setFound(null);
		void Promise.allSettled([within(searchEntries(q)), within(searchNews(q, STORY_COUNT))]).then(([entries, news]) => {
			if (!current) return;
			setFound({
				entries: entries.status === "fulfilled" ? toEntries(entries.value.items, ENTRY_COUNT) : null,
				stories: news.status === "fulfilled" ? toFoundStories(news.value.items, STORY_COUNT) : null,
			});
		});
		return () => {
			current = false;
		};
	}, [q, attempt]);

	const retry = () => setAttempt((n) => n + 1);

	const failed = found !== null && !(found.entries && found.stories);
	useEffect(() => {
		if (!failed) return;
		const onOnline = () => setAttempt((n) => n + 1);
		window.addEventListener("online", onOnline);
		return () => window.removeEventListener("online", onOnline);
	}, [failed]);

	if (found && !found.entries && !found.stories) {
		return <LoadError message={failure("Search results")} onRetry={retry} />;
	}
	if (found?.entries?.length === 0 && found.stories?.length === 0) {
		return (
			<p className="nt-plain" role="status">
				Nothing found for "{q}". Try other words.
			</p>
		);
	}
	return (
		<>
			<p className="sr-only" role="status">
				{summary(found)}
			</p>
			<div className="nt-results">
				<Section id="nt-found-entries" title="Directory" busy={!found}>
					{!found ? (
						<RowsSkeleton count={ENTRY_COUNT} label="Searching the directory" />
					) : !found.entries ? (
						<LoadError message={failure("The directory")} onRetry={retry} />
					) : found.entries.length === 0 ? (
						<p className="nt-plain">Nothing in the directory for these words.</p>
					) : (
						<LinkRows rows={found.entries.map(resultRow)} />
					)}
				</Section>
				<Section id="nt-found-news" title="News" busy={!found}>
					{!found ? (
						<StoriesSkeleton count={STORY_COUNT} />
					) : !found.stories ? (
						<LoadError message={failure("News")} onRetry={retry} />
					) : found.stories.length === 0 ? (
						<p className="nt-plain">No stories with these words.</p>
					) : (
						<Stories stories={found.stories} />
					)}
				</Section>
			</div>
			<a className="btn-secondary nt-all" href={`${WEB_BASE}/search?q=${encodeURIComponent(q)}`}>
				See all results on Update Night
			</a>
		</>
	);
}
