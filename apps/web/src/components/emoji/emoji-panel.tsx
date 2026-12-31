"use client";

import {
	type Emoji,
	SKIN_TONES,
	searchEmoji,
	withSkinTone,
} from "@updatenight/types/emoji";
import { Button } from "@updatenight/ui/components/button";
import { Spinner } from "@updatenight/ui/components/spinner";
import { cn } from "@updatenight/ui/lib/utils";
import { Search } from "lucide-react";
import {
	type KeyboardEvent,
	type RefObject,
	useDeferredValue,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	recentEmoji,
	savedSkinTone,
	saveSkinTone,
} from "@/src/lib/emoji-memory";
import { EmojiGrid, type GridGroup, type GridHandle } from "./emoji-grid";
import { EmojiTabs } from "./emoji-tabs";
import { useEmojiGroups } from "./use-emoji-groups";

/** The hand that shows the skin tone. */
const HAND = { emoji: "✋", toned: true };
/** A tone, and the sign that asks for the picture form, do not change a name. */
const DRESS = /[\u{1F3FB}-\u{1F3FF}\uFE0F]/gu;
const bare = (emoji: string) => emoji.replace(DRESS, "");

const SQUARE =
	"flex size-9 pointer-coarse:size-11 shrink-0 items-center justify-center rounded-full outline-none transition-colors hover:bg-foreground/8 focus-visible:ring-2 focus-visible:ring-ring";

function ToneRow({
	onTone,
	tone,
}: {
	onTone: (tone: string) => void;
	tone: string;
}) {
	return (
		<fieldset className="flex shrink-0 items-center justify-end gap-0.5 px-3 pb-1.5">
			<legend className="sr-only">Skin tone</legend>
			{SKIN_TONES.map(({ id, label }) => (
				<button
					aria-label={label}
					aria-pressed={id === tone}
					className={cn(SQUARE, id === tone && "bg-foreground/10")}
					key={label}
					onClick={() => onTone(id)}
					title={label}
					type="button"
				>
					<span aria-hidden="true" className="text-[20px] leading-none">
						{withSkinTone(HAND, id)}
					</span>
				</button>
			))}
		</fieldset>
	);
}

/** What stands in the place of the emoji: loading, a problem, or no match. */
function Notice({ children }: { children: React.ReactNode }) {
	return (
		<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-[14px] text-foreground/60">
			{children}
		</div>
	);
}

/**
 * The inside of the picker: search, skin tone, the groups and their emoji.
 * It is there at once; only the list of emoji is loaded.
 */
export function EmojiPanel({
	onPick,
	panel,
	search,
}: {
	onPick: (emoji: string) => void;
	panel: RefObject<HTMLDivElement | null>;
	search: RefObject<HTMLInputElement | null>;
}) {
	const { failed, groups, retry } = useEmojiGroups();
	const [query, setQuery] = useState("");
	const asked = useDeferredValue(query.trim());
	const [tone, setTone] = useState(savedSkinTone);
	const [choosingTone, setChoosingTone] = useState(false);
	// As they were when the picker opened, so nothing moves under a finger.
	const [recent] = useState(recentEmoji);
	const [place, setPlace] = useState<string | null>(null);
	const grid = useRef<GridHandle>(null);

	const shown = useMemo((): GridGroup[] => {
		if (!groups) {
			return [];
		}
		const dressed = (emoji: Emoji) => ({
			emoji: withSkinTone(emoji, tone),
			name: emoji.name,
		});
		if (asked) {
			const found = searchEmoji(groups, asked).map(dressed);
			return found.length > 0
				? [{ emojis: found, id: "found", label: "Search results" }]
				: [];
		}
		const names = new Map(
			groups.flatMap(({ emojis }) =>
				emojis.map(({ emoji, name }) => [bare(emoji), name] as const)
			)
		);
		const used = recent.flatMap((emoji) => {
			const name = names.get(bare(emoji));
			return name ? [{ emoji, name }] : [];
		});
		return [
			...(used.length > 0
				? [{ emojis: used, id: "recent", label: "Recently used" }]
				: []),
			...groups.map(({ emojis, id, label }) => ({
				emojis: emojis.map(dressed),
				id,
				label,
			})),
		];
	}, [asked, groups, recent, tone]);

	function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
		// The Enter that ends a word of an input method picks nothing.
		if (event.nativeEvent.isComposing || event.keyCode === 229) {
			return;
		}
		if (event.key === "ArrowDown") {
			event.preventDefault();
			grid.current?.focusFirst();
		}
		if (event.key === "Enter") {
			event.preventDefault();
			// The words typed last, which the list below may not show yet.
			const [best] = groups ? searchEmoji(groups, query) : [];
			if (best) {
				onPick(withSkinTone(best, tone));
			}
		}
	}

	let count = "";
	if (asked && groups) {
		const found = shown[0]?.emojis.length ?? 0;
		count = found === 1 ? "1 emoji found" : `${found} emoji found`;
	}

	return (
		<div
			className="flex h-[50dvh] min-h-0 flex-col outline-none sm:h-full"
			data-emoji-panel=""
			ref={panel}
			tabIndex={-1}
		>
			<div className="flex shrink-0 items-center gap-1.5 px-3 pt-3 pb-1.5">
				<label className="relative min-w-0 flex-1">
					<span className="sr-only">Search emoji</span>
					<Search
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground/50"
					/>
					<input
						autoComplete="off"
						autoCorrect="off"
						className="h-9 pointer-coarse:h-11 w-full min-w-0 rounded-full bg-foreground/6 pr-3 pl-9 pointer-coarse:text-base text-[14px] text-foreground outline-none placeholder:text-foreground/50 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
						enterKeyHint="done"
						onChange={(event) => setQuery(event.target.value)}
						onKeyDown={onSearchKey}
						placeholder="Search emoji"
						ref={search}
						spellCheck={false}
						type="search"
						value={query}
					/>
				</label>
				<button
					aria-expanded={choosingTone}
					aria-label="Skin tone"
					className={cn(SQUARE, choosingTone && "bg-foreground/10")}
					onClick={() => setChoosingTone((open) => !open)}
					title="Skin tone"
					type="button"
				>
					<span aria-hidden="true" className="text-[20px] leading-none">
						{withSkinTone(HAND, tone)}
					</span>
				</button>
			</div>
			{choosingTone && (
				<ToneRow
					onTone={(next) => {
						setTone(next);
						saveSkinTone(next);
						setChoosingTone(false);
					}}
					tone={tone}
				/>
			)}
			<p className="sr-only" role="status">
				{count}
			</p>
			{!(groups || failed) && (
				<Notice>
					<Spinner aria-label="Loading emoji" className="size-5" />
				</Notice>
			)}
			{failed && !groups && (
				<Notice>
					<p role="alert">The emoji did not load.</p>
					<Button
						className="pointer-coarse:h-11"
						onClick={retry}
						size="sm"
						type="button"
						variant="secondary"
					>
						Try again
					</Button>
				</Notice>
			)}
			{groups && shown.length === 0 && (
				<Notice>
					<p className="max-w-full break-words">No emoji for “{asked}”.</p>
				</Notice>
			)}
			{shown.length > 0 && (
				<EmojiGrid
					groups={shown}
					handle={grid}
					key={asked ? "found" : "all"}
					onLeaveTop={() => search.current?.focus()}
					onPick={onPick}
					onPlace={setPlace}
				/>
			)}
			{groups && !asked && (
				<EmojiTabs
					groups={shown}
					onGo={(id) => {
						setPlace(id);
						grid.current?.goTo(id);
					}}
					place={place ?? shown[0]?.id ?? ""}
				/>
			)}
		</div>
	);
}
