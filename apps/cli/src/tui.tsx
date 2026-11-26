import {
	useKeyboard,
	useRenderer,
	useTerminalDimensions,
} from "@opentui/react";
import type { CatalogEntryKind } from "@updatenight/types/entry";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogApi, Entry, NewsItem } from "./api.ts";
import { createApiClient } from "./api.ts";
import { openExternalUrl } from "./auth.ts";
import { installEntryFiles } from "./install-files.ts";
import { toDisplayEntry, toDisplayNewsItem } from "./output.ts";
import { terminalText } from "./security.ts";

const COLORS = {
	background: "#11131a",
	border: "#343946",
	cyan: "#67d8d2",
	error: "#ff7c79",
	foreground: "#e9e9ee",
	green: "#9bd49d",
	muted: "#8f96a4",
	row: "#222733",
	yellow: "#f6c453",
} as const;

const TABS = ["Search", "News", "Browse"] as const;
type Tab = (typeof TABS)[number];

const KINDS: readonly {
	readonly kind: CatalogEntryKind;
	readonly label: string;
}[] = [
	{ kind: "tool", label: "Tools" },
	{ kind: "skill", label: "Skills" },
	{ kind: "mcp", label: "MCP Servers" },
	{ kind: "component-library", label: "Component Libraries" },
	{ kind: "component", label: "Components" },
];

const CATEGORIES: readonly {
	readonly label: string;
	readonly slug: string | null;
}[] = [
	{ label: "All categories", slug: null },
	{ label: "Agent Frameworks", slug: "agent-framework" },
	{ label: "TypeScript", slug: "typescript" },
	{ label: "Python", slug: "python" },
	{ label: "LLMs", slug: "llm" },
	{ label: "Embeddings", slug: "embedding" },
	{ label: "Vector DBs", slug: "vector-db" },
	{ label: "RAG", slug: "rag" },
	{ label: "MCP Servers", slug: "mcp-server" },
	{ label: "CLIs", slug: "cli" },
	{ label: "SDKs", slug: "sdk" },
	{ label: "UI", slug: "ui" },
	{ label: "Testing", slug: "testing" },
	{ label: "Observability", slug: "observability" },
	{ label: "Deployment", slug: "deployment" },
	{ label: "Search", slug: "search" },
	{ label: "Code Gen", slug: "code-gen" },
	{ label: "Data", slug: "data" },
	{ label: "Voice", slug: "voice" },
	{ label: "Multimodal", slug: "multimodal" },
	{ label: "Fine-Tuning", slug: "fine-tuning" },
	{ label: "Other", slug: "other" },
];

type SelectedItem =
	| { readonly kind: "entry"; readonly item: Entry }
	| { readonly kind: "news"; readonly item: NewsItem };

export interface CatalogAppProps {
	readonly api?: CatalogApi;
	readonly token: string | null;
	readonly onInstall?: (entry: Entry) => Promise<string>;
	readonly onQuit?: () => void;
}

export const visibleWindowStart = (
	selectedIndex: number,
	itemCount: number,
	windowSize: number,
): number =>
	Math.max(
		0,
		Math.min(
			selectedIndex - windowSize + 1,
			Math.max(0, itemCount - windowSize),
		),
	);

const truncate = (value: string, maximumLength: number): string => {
	if (value.length <= maximumLength) {
		return value;
	}
	return maximumLength > 1 ? `${value.slice(0, maximumLength - 1)}…` : "…";
};

const nextTab = (tab: Tab, direction: 1 | -1): Tab => {
	const currentIndex = TABS.indexOf(tab);
	const nextIndex = (currentIndex + direction + TABS.length) % TABS.length;
	return TABS[nextIndex] ?? "Search";
};

const nextIndex = (
	current: number,
	direction: -1 | 1,
	count: number,
): number =>
	count === 0 ? 0 : Math.max(0, Math.min(count - 1, current + direction));

const printableCharacter = (key: {
	readonly ctrl: boolean;
	readonly meta: boolean;
	readonly name: string;
	readonly option: boolean;
	readonly shift: boolean;
}): string | null => {
	if (key.ctrl || key.meta || key.option) {
		return null;
	}
	if (key.name === "space") {
		return " ";
	}
	if (key.name.length !== 1) {
		return null;
	}
	return key.shift && /^[a-z]$/.test(key.name)
		? key.name.toUpperCase()
		: key.name;
};

const statusMessage = (error: unknown): string =>
	error instanceof Error ? error.message : "The request failed.";

export function CatalogApp({
	api: providedApi,
	token,
	onInstall,
	onQuit,
}: CatalogAppProps) {
	const renderer = useRenderer();
	const { height, width } = useTerminalDimensions();
	const api = useMemo(() => providedApi ?? createApiClient(), [providedApi]);
	const searchSequence = useRef(0);
	const [tab, setTab] = useState<Tab>("Search");
	const [searchInput, setSearchInput] = useState("");
	const [searchResults, setSearchResults] = useState<Entry[]>([]);
	const [searchLoading, setSearchLoading] = useState(false);
	const [newsItems, setNewsItems] = useState<NewsItem[]>([]);
	const [newsLoading, setNewsLoading] = useState(false);
	const [browseKind, setBrowseKind] = useState<CatalogEntryKind>("tool");
	const [browseCategoryIndex, setBrowseCategoryIndex] = useState(1);
	const [browseResults, setBrowseResults] = useState<Entry[]>([]);
	const [browseLoading, setBrowseLoading] = useState(false);
	const [searchSelection, setSearchSelection] = useState(0);
	const [newsSelection, setNewsSelection] = useState(0);
	const [browseSelection, setBrowseSelection] = useState(0);
	const [detail, setDetail] = useState<SelectedItem | null>(null);
	const [status, setStatus] = useState<string | null>(null);
	const [reloadVersion, setReloadVersion] = useState(0);

	const quit = onQuit ?? (() => renderer.destroy());
	const rowCapacity = Math.max(1, Math.floor((height - 9) / 3));

	useEffect(() => {
		const query = searchInput.trim();
		searchSequence.current += 1;
		const sequence = searchSequence.current;
		if (!query) {
			setSearchResults([]);
			setSearchSelection(0);
			setSearchLoading(false);
			return;
		}

		const controller = new AbortController();
		const timer = setTimeout(() => {
			setSearchLoading(true);
			setStatus(null);
			const request = token
				? api.semanticSearch({
						query,
						limit: 20,
						token,
						signal: controller.signal,
					})
				: api.listEntries({
						filters: { query },
						limit: 20,
						pagination: { mode: "page", page: 1 },
						token,
						signal: controller.signal,
					});
			void request
				.then((result) => {
					if (searchSequence.current !== sequence) {
						return;
					}
					setSearchResults(result.items.map((item) => toDisplayEntry(item)));
					setSearchSelection(0);
				})
				.catch((error: unknown) => {
					if (controller.signal.aborted) {
						return;
					}
					setStatus(`Search failed: ${statusMessage(error)}`);
				})
				.finally(() => {
					if (searchSequence.current === sequence) {
						setSearchLoading(false);
					}
				});
		}, 400);

		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [api, searchInput, token]);

	useEffect(() => {
		const isReload = reloadVersion > 0;
		if (isReload) {
			setStatus(null);
		}
		const controller = new AbortController();
		setNewsLoading(true);
		void api
			.getNews({
				days: 7,
				limit: 30,
				page: 1,
				token,
				signal: controller.signal,
			})
			.then((result) => {
				if (!controller.signal.aborted) {
					setNewsItems(result.items.map((item) => toDisplayNewsItem(item)));
					setNewsSelection(0);
					setStatus(null);
				}
			})
			.catch((error: unknown) => {
				if (!controller.signal.aborted) {
					setStatus(`News failed: ${statusMessage(error)}`);
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) {
					setNewsLoading(false);
				}
			});
		return () => controller.abort();
	}, [api, reloadVersion, token]);

	useEffect(() => {
		const isReload = reloadVersion > 0;
		if (isReload) {
			setStatus(null);
		}
		if (tab !== "Browse") {
			return;
		}
		const controller = new AbortController();
		const category = CATEGORIES[browseCategoryIndex] ?? CATEGORIES[0];
		setBrowseLoading(true);
		void api
			.listEntries({
				filters: {
					kind: browseKind,
					...(category?.slug ? { category: category.slug } : {}),
				},
				limit: 20,
				pagination: { mode: "page", page: 1 },
				token,
				signal: controller.signal,
			})
			.then((result) => {
				if (!controller.signal.aborted) {
					setBrowseResults(result.items.map((item) => toDisplayEntry(item)));
					setBrowseSelection(0);
					setStatus(null);
				}
			})
			.catch((error: unknown) => {
				if (!controller.signal.aborted) {
					setStatus(`Browse failed: ${statusMessage(error)}`);
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) {
					setBrowseLoading(false);
				}
			});
		return () => controller.abort();
	}, [api, browseCategoryIndex, browseKind, reloadVersion, tab, token]);

	useKeyboard((key) => {
		if (key.ctrl && key.name === "c") {
			quit();
			return;
		}
		if (detail) {
			if (key.name === "escape") {
				setDetail(null);
			} else if (key.name === "i" && detail.kind === "entry") {
				setStatus(`Fetching files for ${detail.item.name}...`);
				const install = onInstall
					? onInstall(detail.item)
					: installEntryFiles({
							api,
							directory: process.cwd(),
							entry: { kind: detail.item.kind, slug: detail.item.slug },
						}).then(
							(result) =>
								`Installed ${result.files.length} file${result.files.length === 1 ? "" : "s"} in ${result.directory}.`,
						);
				void install.then(setStatus).catch((error: unknown) => {
					setStatus(statusMessage(error));
				});
			} else if (key.name === "o") {
				const target =
					detail.kind === "entry"
						? detail.item.homepageUrl
						: detail.item.sourceUrl;
				try {
					openExternalUrl(target);
					setStatus(`Opened ${target}`);
				} catch (error) {
					setStatus(statusMessage(error));
				}
			}
			return;
		}

		if (key.name === "tab" || key.name === "backtab") {
			setTab(nextTab(tab, key.name === "backtab" || key.shift ? -1 : 1));
			return;
		}
		if (
			tab !== "Search" &&
			(key.name === "1" || key.name === "2" || key.name === "3")
		) {
			setTab(TABS[Number(key.name) - 1] ?? "Search");
			return;
		}
		if (key.name === "escape") {
			setSearchInput("");
			setStatus(null);
			return;
		}
		if (key.name === "q" && tab !== "Search") {
			quit();
			return;
		}
		if (key.name === "r" && tab !== "Search") {
			setReloadVersion((version) => version + 1);
			return;
		}

		if (tab === "Search") {
			if (key.name === "down") {
				setSearchSelection((index) =>
					nextIndex(index, 1, searchResults.length),
				);
			} else if (key.name === "up") {
				setSearchSelection((index) =>
					nextIndex(index, -1, searchResults.length),
				);
			} else if (key.name === "enter" || key.name === "return") {
				const item = searchResults[searchSelection];
				if (item) {
					setDetail({ kind: "entry", item });
				}
			} else if (key.name === "backspace") {
				setSearchInput((value) => value.slice(0, -1));
			} else {
				const character = printableCharacter(key);
				if (character) {
					setSearchInput((value) => value + character);
				}
			}
			return;
		}

		if (key.name === "down" || key.name === "j") {
			if (tab === "News") {
				setNewsSelection((index) => nextIndex(index, 1, newsItems.length));
			} else {
				setBrowseSelection((index) =>
					nextIndex(index, 1, browseResults.length),
				);
			}
		} else if (key.name === "up" || key.name === "k") {
			if (tab === "News") {
				setNewsSelection((index) => nextIndex(index, -1, newsItems.length));
			} else {
				setBrowseSelection((index) =>
					nextIndex(index, -1, browseResults.length),
				);
			}
		} else if (key.name === "enter" || key.name === "return") {
			if (tab === "News") {
				const item = newsItems[newsSelection];
				if (item) {
					setDetail({ kind: "news", item });
				}
			} else {
				const item = browseResults[browseSelection];
				if (item) {
					setDetail({ kind: "entry", item });
				}
			}
		} else if (tab === "Browse" && (key.name === "left" || key.name === "h")) {
			const currentIndex = KINDS.findIndex(({ kind }) => kind === browseKind);
			const previousKind = KINDS[Math.max(0, currentIndex - 1)];
			if (previousKind) {
				setBrowseKind(previousKind.kind);
				if (
					previousKind.kind === "component-library" ||
					previousKind.kind === "component"
				) {
					setBrowseCategoryIndex(0);
				}
			}
		} else if (tab === "Browse" && (key.name === "right" || key.name === "l")) {
			const currentIndex = KINDS.findIndex(({ kind }) => kind === browseKind);
			const nextKind = KINDS[Math.min(KINDS.length - 1, currentIndex + 1)];
			if (nextKind) {
				setBrowseKind(nextKind.kind);
				if (
					nextKind.kind === "component-library" ||
					nextKind.kind === "component"
				) {
					setBrowseCategoryIndex(0);
				}
			}
		} else if (tab === "Browse" && key.name === "[") {
			setBrowseCategoryIndex((index) => Math.max(0, index - 1));
		} else if (tab === "Browse" && key.name === "]") {
			setBrowseCategoryIndex((index) =>
				Math.min(CATEGORIES.length - 1, index + 1),
			);
		}
	});

	const currentKind = KINDS.find(({ kind }) => kind === browseKind);
	const currentCategory = CATEGORIES[browseCategoryIndex] ?? CATEGORIES[0];
	// Status lines can quote API errors, so they are cleaned before drawing.
	const visibleStatus = status === null ? null : terminalText(status);
	return (
		<box
			backgroundColor={COLORS.background}
			flexDirection="column"
			height="100%"
			width="100%"
		>
			<box
				border
				borderColor={COLORS.border}
				borderStyle="rounded"
				flexDirection="row"
				height={3}
				justifyContent="space-between"
				paddingX={1}
			>
				<box flexDirection="row" gap={1}>
					<text fg={COLORS.yellow}>
						<strong>UPDATE NIGHT</strong>
					</text>
					<text fg={COLORS.muted}>CATALOG / DISCOVERY</text>
				</box>
				<text fg={token ? COLORS.green : COLORS.muted}>
					{token ? "● signed in" : "○ guest"}
				</text>
			</box>

			<box flexDirection="row" gap={2} height={2} paddingX={2} paddingTop={1}>
				{TABS.map((tabName, index) => (
					<text
						fg={tab === tabName ? COLORS.yellow : COLORS.muted}
						key={tabName}
					>
						{tab === tabName ? "› " : "  "}
						<strong>{`${index + 1} ${tabName}`}</strong>
					</text>
				))}
			</box>

			<box flexDirection="column" flexGrow={1} gap={1} paddingX={1}>
				{tab === "Search" ? (
					<SearchView
						height={rowCapacity}
						items={searchResults}
						loading={searchLoading}
						query={searchInput}
						selectedIndex={searchSelection}
					/>
				) : null}
				{tab === "News" ? (
					<NewsView
						height={rowCapacity}
						items={newsItems}
						loading={newsLoading}
						selectedIndex={newsSelection}
					/>
				) : null}
				{tab === "Browse" ? (
					<BrowseView
						category={currentCategory?.label ?? "All categories"}
						height={rowCapacity}
						items={browseResults}
						kind={currentKind?.label ?? "Tools"}
						loading={browseLoading}
						selectedIndex={browseSelection}
					/>
				) : null}
			</box>

			<box
				flexDirection="row"
				height={1}
				justifyContent="space-between"
				paddingX={1}
			>
				<text fg={visibleStatus ? COLORS.error : COLORS.muted}>
					{visibleStatus ??
						"Tab/Shift+Tab switch · ↑↓/jk move · Enter details · o open URL · Ctrl+C quit"}
				</text>
				<text fg={COLORS.muted}>
					{tab === "Search"
						? "type to search · Esc clear"
						: tab === "Browse"
							? "←→ kind · [ ] category · r reload"
							: "r reload · q quit"}
				</text>
			</box>

			{detail ? (
				<DetailDialog
					detail={detail}
					height={height}
					status={visibleStatus}
					width={width}
				/>
			) : null}
		</box>
	);
}

function SearchView({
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

function NewsView({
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

function BrowseView({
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

function DetailDialog({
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
