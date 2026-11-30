import { Fragment, type ReactNode } from "react";
import type { Entry, NewsItem } from "./api.ts";
import { visibleWindowStart } from "./tui-state.ts";
import { truncate } from "./tui-text.ts";
import { COLORS } from "./tui-theme.ts";

export function SearchView({
	height,
	items,
	loading,
	query,
	selectedIndex,
}: {
	readonly height: number;
	readonly items: readonly Entry[];
	readonly loading: boolean;
	readonly query: string;
	readonly selectedIndex: number;
}) {
	return (
		<>
			<box
				border
				borderColor={COLORS.border}
				borderStyle="rounded"
				paddingX={1}
			>
				<text fg={COLORS.foreground}>
					<span fg={COLORS.yellow}>⌕ </span>
					{query || "Search the catalog"}
					{loading ? <span fg={COLORS.cyan}> ⟳</span> : null}
				</text>
			</box>
			<ListPanel
				emptyMessage="Type to search published entries."
				height={height}
				itemKey={entryKey}
				items={items}
				loading={loading}
				renderItem={renderEntryRow}
				selectedIndex={selectedIndex}
				title="Results"
			/>
		</>
	);
}

export function NewsView({
	height,
	items,
	loading,
	selectedIndex,
}: {
	readonly height: number;
	readonly items: readonly NewsItem[];
	readonly loading: boolean;
	readonly selectedIndex: number;
}) {
	return (
		<ListPanel
			emptyMessage="No news items found."
			height={height}
			itemKey={(item) => item.sourceUrl + item.title}
			items={items}
			loading={loading}
			renderItem={(item, selected) => (
				<NewsRow item={item} selected={selected} />
			)}
			selectedIndex={selectedIndex}
			title="AI News · last 7 days"
		/>
	);
}

export function BrowseView({
	category,
	height,
	items,
	kind,
	loading,
	selectedIndex,
}: {
	readonly category: string;
	readonly height: number;
	readonly items: readonly Entry[];
	readonly kind: string;
	readonly loading: boolean;
	readonly selectedIndex: number;
}) {
	return (
		<>
			<box
				border
				borderColor={COLORS.border}
				borderStyle="rounded"
				flexDirection="row"
				gap={2}
				paddingX={1}
			>
				<text fg={COLORS.foreground}>
					Kind: <span fg={COLORS.yellow}>{kind}</span>
				</text>
				<text fg={COLORS.foreground}>
					Category: <span fg={COLORS.cyan}>{category}</span>
				</text>
				{loading ? <text fg={COLORS.cyan}>⟳</text> : null}
			</box>
			<ListPanel
				emptyMessage="No entries in this category."
				height={height}
				itemKey={entryKey}
				items={items}
				loading={loading}
				renderItem={renderEntryRow}
				selectedIndex={selectedIndex}
				title="Entries"
			/>
		</>
	);
}

const entryKey = (entry: Entry): string => `${entry.kind}/${entry.slug}`;

const renderEntryRow = (entry: Entry, selected: boolean) => (
	<EntryRow entry={entry} selected={selected} />
);

/**
 * A bordered list that shows the window of rows around the selection, an
 * empty or loading line, and a "Showing a–b of n" line when rows are cut.
 */
function ListPanel<T>({
	emptyMessage,
	height,
	itemKey,
	items,
	loading,
	renderItem,
	selectedIndex,
	title,
}: {
	readonly emptyMessage: string;
	readonly height: number;
	readonly itemKey: (item: T) => string;
	readonly items: readonly T[];
	readonly loading: boolean;
	readonly renderItem: (item: T, selected: boolean) => ReactNode;
	readonly selectedIndex: number;
	readonly title: string;
}) {
	const capacity = Math.max(1, height);
	const start = visibleWindowStart(selectedIndex, items.length, capacity);
	const visibleItems = items.slice(start, start + capacity);
	return (
		<box
			border
			borderColor={COLORS.border}
			borderStyle="rounded"
			flexDirection="column"
			flexGrow={1}
			padding={1}
		>
			<PanelHeading loading={loading} title={title} />
			{visibleItems.length === 0 ? (
				<EmptyState loading={loading} message={emptyMessage} />
			) : (
				<box flexDirection="column" flexGrow={1} paddingTop={1}>
					{visibleItems.map((item, index) => (
						<Fragment key={itemKey(item)}>
							{renderItem(item, start + index === selectedIndex)}
						</Fragment>
					))}
					{items.length > visibleItems.length ? (
						<text fg={COLORS.muted}>
							{"Showing " +
								(start + 1) +
								"–" +
								(start + visibleItems.length) +
								" of " +
								items.length}
						</text>
					) : null}
				</box>
			)}
		</box>
	);
}

function NewsRow({
	item,
	selected,
}: {
	readonly item: NewsItem;
	readonly selected: boolean;
}) {
	return (
		<box
			backgroundColor={selected ? COLORS.row : "transparent"}
			flexDirection="column"
			paddingX={1}
			width="100%"
		>
			<text fg={selected ? COLORS.yellow : COLORS.foreground}>
				{selected ? "› " : "  "}
				<strong>{truncate(item.title, 100)}</strong>
			</text>
			<text fg={COLORS.muted}>
				{"  " + item.postedAt.slice(0, 10) + "  ·  " + item.topics.join(", ")}
			</text>
			<box marginBottom={1} />
		</box>
	);
}

function EntryRow({
	entry,
	selected,
}: {
	readonly entry: Entry;
	readonly selected: boolean;
}) {
	const category = entry.categories[0] ?? "Uncategorized";
	return (
		<box
			backgroundColor={selected ? COLORS.row : "transparent"}
			flexDirection="column"
			paddingX={1}
			width="100%"
		>
			<box flexDirection="row" gap={1}>
				<text fg={selected ? COLORS.yellow : COLORS.muted}>
					{selected ? "›" : " "}
				</text>
				<text fg={selected ? COLORS.yellow : COLORS.foreground}>
					<strong>{truncate(entry.name, 60)}</strong>
				</text>
				<text fg={COLORS.green}>{entry.pricing ?? "—"}</text>
			</box>
			<box flexDirection="row" gap={1} paddingLeft={2}>
				<text fg={COLORS.muted}>{truncate(entry.tagline, 88)}</text>
				<text fg={COLORS.cyan}>{category}</text>
			</box>
			<box marginBottom={1} />
		</box>
	);
}

function PanelHeading({
	loading,
	title,
}: {
	readonly loading: boolean;
	readonly title: string;
}) {
	return (
		<box flexDirection="row" gap={1}>
			<text fg={COLORS.yellow}>
				<strong>{title}</strong>
			</text>
			{loading ? <text fg={COLORS.cyan}>⟳</text> : null}
		</box>
	);
}

function EmptyState({
	loading,
	message,
}: {
	readonly loading: boolean;
	readonly message: string;
}) {
	return (
		<box flexDirection="column" paddingLeft={1} paddingTop={1}>
			<text fg={COLORS.muted}>{loading ? "Loading…" : message}</text>
		</box>
	);
}
