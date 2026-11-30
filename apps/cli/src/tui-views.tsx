import type { Entry, NewsItem } from "./api.ts";
import type { SelectedItem } from "./tui-helpers.ts";
import { COLORS, truncate, visibleWindowStart } from "./tui-helpers.ts";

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
			<EntryPanel
				height={height}
				items={items}
				loading={loading}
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
			<PanelHeading loading={loading} title="AI News · last 7 days" />
			{visibleItems.length === 0 ? (
				<EmptyState loading={loading} message="No news items found." />
			) : (
				<box flexDirection="column" flexGrow={1} paddingTop={1}>
					{visibleItems.map((item, index) => {
						const absoluteIndex = start + index;
						const selected = absoluteIndex === selectedIndex;
						return (
							<box
								backgroundColor={selected ? COLORS.row : "transparent"}
								flexDirection="column"
								key={item.sourceUrl + item.title}
								paddingX={1}
								width="100%"
							>
								<text fg={selected ? COLORS.yellow : COLORS.foreground}>
									{selected ? "› " : "  "}
									<strong>{truncate(item.title, 100)}</strong>
								</text>
								<text fg={COLORS.muted}>
									{"  " +
										item.postedAt.slice(0, 10) +
										"  ·  " +
										item.topics.join(", ")}
								</text>
								<box marginBottom={1} />
							</box>
						);
					})}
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
			<EntryPanel
				height={height}
				items={items}
				loading={loading}
				selectedIndex={selectedIndex}
				title="Entries"
			/>
		</>
	);
}

function EntryPanel({
	height,
	items,
	loading,
	selectedIndex,
	title,
}: {
	readonly height: number;
	readonly items: readonly Entry[];
	readonly loading: boolean;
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
				<EmptyState
					loading={loading}
					message={
						title === "Results"
							? "Type to search published entries."
							: "No entries in this category."
					}
				/>
			) : (
				<box flexDirection="column" flexGrow={1} paddingTop={1}>
					{visibleItems.map((item, index) => {
						const absoluteIndex = start + index;
						return (
							<EntryRow
								key={`${item.kind}/${item.slug}`}
								entry={item}
								selected={absoluteIndex === selectedIndex}
							/>
						);
					})}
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

export function DetailDialog({
	detail,
	height,
	status,
	width,
}: {
	readonly detail: SelectedItem;
	readonly height: number;
	readonly status: string | null;
	readonly width: number;
}) {
	const dialogWidth = Math.max(30, Math.floor(width * 0.8));
	const dialogHeight = Math.max(8, Math.floor(height * 0.8));
	return (
		<box
			alignItems="center"
			backgroundColor="#08090d"
			height="100%"
			justifyContent="center"
			left={0}
			position="absolute"
			top={0}
			width="100%"
		>
			<box
				backgroundColor="#191d26"
				border
				borderColor={COLORS.yellow}
				borderStyle="double"
				flexDirection="column"
				height={dialogHeight}
				padding={1}
				width={dialogWidth}
			>
				<box flexDirection="row" justifyContent="space-between">
					<text fg={COLORS.yellow}>
						<strong>
							{detail.kind === "entry" ? "ENTRY DETAIL" : "NEWS DETAIL"}
						</strong>
					</text>
					<text fg={COLORS.muted}>
						{`Esc close · o open URL${detail.kind === "entry" ? " · i install files" : ""}`}
					</text>
				</box>
				<scrollbox flexGrow={1} focused>
					{detail.kind === "entry" ? (
						<EntryDetail entry={detail.item} />
					) : (
						<NewsDetail item={detail.item} />
					)}
				</scrollbox>
				{status ? (
					<text
						fg={status.startsWith("Installed") ? COLORS.green : COLORS.error}
					>
						{status}
					</text>
				) : null}
			</box>
		</box>
	);
}

function EntryDetail({ entry }: { readonly entry: Entry }) {
	return (
		<box flexDirection="column" paddingTop={1}>
			<text fg={COLORS.foreground}>
				<strong>{entry.name}</strong>
			</text>
			<text fg={COLORS.muted}>{entry.tagline}</text>
			<box marginBottom={1} />
			{entry.description ? (
				<>
					<text fg={COLORS.foreground}>{entry.description}</text>
					<box marginBottom={1} />
				</>
			) : null}
			{entry.installSnippet ? (
				<>
					<text fg={COLORS.yellow}>
						<strong>Install</strong>
					</text>
					<text fg={COLORS.cyan}>{entry.installSnippet}</text>
					<box marginBottom={1} />
				</>
			) : null}
			<text fg={COLORS.foreground}>{`Pricing: ${entry.pricing ?? "—"}`}</text>
			<text fg={COLORS.foreground}>
				{`Categories: ${entry.categories.join(", ") || "Uncategorized"}`}
			</text>
			<text fg={COLORS.cyan}>{`Homepage: ${entry.homepageUrl}`}</text>
			{entry.repoUrl ? (
				<text fg={COLORS.cyan}>{`Repository: ${entry.repoUrl}`}</text>
			) : null}
			{entry.docsUrl ? (
				<text fg={COLORS.cyan}>{`Docs: ${entry.docsUrl}`}</text>
			) : null}
		</box>
	);
}

function NewsDetail({ item }: { readonly item: NewsItem }) {
	return (
		<box flexDirection="column" paddingTop={1}>
			<text fg={COLORS.foreground}>
				<strong>{item.title}</strong>
			</text>
			<text fg={COLORS.muted}>
				{`${item.postedAt.slice(0, 10)}  ·  ${item.sourceName}`}
			</text>
			<box marginBottom={1} />
			<text fg={COLORS.foreground}>{item.summary}</text>
			<box marginBottom={1} />
			<text fg={COLORS.cyan}>{`Topics: ${item.topics.join(", ")}`}</text>
			<text fg={COLORS.cyan}>{`Source: ${item.sourceUrl}`}</text>
		</box>
	);
}
