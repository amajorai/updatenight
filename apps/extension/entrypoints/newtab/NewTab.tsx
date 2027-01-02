import { type FormEvent, type KeyboardEvent, type RefObject, useRef, useState } from "react";
import { WEB_BASE } from "@/lib/config";
import { NEWS_COUNT, TOOL_COUNT } from "@/lib/newtab-feed";
import { timeAgo } from "@/lib/time-ago";
import { Icon } from "../popup/Icon";
import { LinkRows } from "../popup/views/LinkRows";
import { LoadError } from "../popup/views/LoadError";
import { KeysDialog } from "./KeysDialog";
import { entryRow, failure, RowsSkeleton, Section, Stories, StoriesSkeleton, useBackOnline } from "./parts";
import { Results } from "./Results";
import { Saves } from "./Saves";
import { type FeedState, useFeed } from "./use-feed";
import { moveChoice, useKeys } from "./use-keys";

/** The words of the open search, so Back from a result finds it again. */
const QUERY_KEY = "un_newtab_query";

function FeedNote({ feed, loading, failed, retry }: FeedState) {
	const stale = (failed.news && feed?.news.length) || (failed.tools && feed?.tools.length);
	if (!stale) return null;
	const age = feed?.at ? ` This is the feed from ${timeAgo(feed.at)}.` : "";
	return (
		<p className="nt-note" role="status">
			{navigator.onLine ? "The feed could not refresh." : "You are offline."}
			{age}
			<button type="button" className="btn-secondary btn-small" disabled={loading} onClick={retry}>
				Try again
			</button>
		</p>
	);
}

function FeedNews({ feed, loading, failed, retry }: FeedState) {
	const stories = feed?.news ?? [];
	const online = useBackOnline();
	return (
		<Section id="nt-news" title="News" link={{ href: `${WEB_BASE}/news`, label: "All news" }} busy={loading}>
			{stories.length > 0 ? (
				<Stories key={online} stories={stories} lead />
			) : loading ? (
				<StoriesSkeleton count={NEWS_COUNT} lead />
			) : failed.news ? (
				<LoadError message={failure("News")} onRetry={retry} />
			) : (
				<p className="nt-plain">No news in the last seven days.</p>
			)}
		</Section>
	);
}

function FeedTools({ feed, loading, failed, retry }: FeedState) {
	const tools = feed?.tools ?? [];
	const online = useBackOnline();
	return (
		<Section
			id="nt-tools"
			title="New tools"
			link={{ href: `${WEB_BASE}/directory?type=tools`, label: "All tools" }}
			busy={loading}
		>
			{tools.length > 0 ? (
				<LinkRows key={online} rows={tools.map(entryRow)} />
			) : loading ? (
				<RowsSkeleton count={TOOL_COUNT} label="Loading new tools" />
			) : failed.tools ? (
				<LoadError message={failure("New tools")} onRetry={retry} />
			) : (
				<p className="nt-plain">No new tools yet.</p>
			)}
		</Section>
	);
}

/**
 * The search box. It never takes the focus by itself: on a new tab that
 * belongs to the address bar. The slash key goes to it from the page.
 */
function SearchBox({
	asked,
	input,
	onAsk,
	onClear,
	onType,
	value,
}: {
	asked: string;
	input: RefObject<HTMLInputElement | null>;
	onAsk: (q: string) => void;
	onClear: () => void;
	onType: (words: string) => void;
	value: string;
}) {
	function onSubmit(event: FormEvent) {
		event.preventDefault();
		onAsk(value.trim());
	}

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		// The keys of an IME candidate list are not for us.
		if (event.nativeEvent.isComposing || event.keyCode === 229) return;
		if (event.key === "Escape") {
			event.preventDefault();
			onClear();
		} else if (event.key === "ArrowDown" && moveChoice("down")) {
			event.preventDefault();
		}
	}

	return (
		<form className="nt-search" role="search" onSubmit={onSubmit}>
			<Icon name="search" size={18} />
			<input
				ref={input}
				type="search"
				value={value}
				onChange={(event) => onType(event.target.value)}
				onKeyDown={onKeyDown}
				placeholder="Search tools and news"
				aria-label="Search tools and news on Update Night"
				aria-keyshortcuts="/"
				enterKeyHint="search"
				autoComplete="off"
				spellCheck={false}
				maxLength={200}
			/>
			{value || asked ? (
				<button type="button" className="icon-btn" aria-label="Clear the search" onClick={onClear}>
					<Icon name="x" size={16} />
				</button>
			) : (
				<span className="nt-key" aria-hidden="true">
					/
				</span>
			)}
		</form>
	);
}

export function NewTab() {
	const feed = useFeed();
	const [asked, setAsked] = useState({ q: sessionStorage.getItem(QUERY_KEY) ?? "", turn: 0 });
	const [words, setWords] = useState(asked.q);
	const [help, setHelp] = useState(false);
	const input = useRef<HTMLInputElement>(null);

	function ask(q: string) {
		sessionStorage.setItem(QUERY_KEY, q);
		// Enter on the same words asks again.
		setAsked((last) => ({ q, turn: last.turn + 1 }));
	}

	function clear() {
		setWords("");
		ask("");
		input.current?.focus();
	}

	useKeys({
		clear: asked.q || words ? clear : null,
		help: () => setHelp(true),
		search: () => input.current?.focus(),
	});

	return (
		<div className="nt">
			<header className="nt-head">
				<a className="nt-brand" href={WEB_BASE}>
					<img className="brand-logo" src="/logo.svg" alt="" width={18} height={18} />
					<h1 className="brand-name">Update Night</h1>
				</a>
				<div className="nt-head-buttons">
					<button
						type="button"
						className="icon-btn"
						aria-label="Keyboard shortcuts"
						aria-keyshortcuts="?"
						title="Keyboard shortcuts (?)"
						onClick={() => setHelp(true)}
					>
						<Icon name="keyboard" size={18} />
					</button>
					<button
						type="button"
						className="icon-btn"
						aria-label="Settings"
						title="Settings"
						onClick={() => void browser.runtime.openOptionsPage()}
					>
						<Icon name="settings" size={18} />
					</button>
				</div>
			</header>
			<main>
				<SearchBox
					asked={asked.q}
					input={input}
					onAsk={ask}
					onClear={clear}
					onType={setWords}
					value={words}
				/>
				{asked.q && <Results key={asked.turn} q={asked.q} />}
				{/* Hidden, not removed, so clearing the search does not load it all again. */}
				<div hidden={asked.q !== ""}>
					<FeedNote {...feed} />
					<div className="nt-columns">
						<FeedNews {...feed} />
						<div className="nt-side">
							<Saves />
							<FeedTools {...feed} />
						</div>
					</div>
				</div>
			</main>
			{help && <KeysDialog onClose={() => setHelp(false)} />}
		</div>
	);
}
