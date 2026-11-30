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
import type { SelectedItem, Tab } from "./tui-helpers.ts";
import {
	CATEGORIES,
	COLORS,
	KINDS,
	nextIndex,
	nextTab,
	printableCharacter,
	statusMessage,
	TABS,
} from "./tui-helpers.ts";
import {
	BrowseView,
	DetailDialog,
	NewsView,
	SearchView,
} from "./tui-views.tsx";

export { visibleWindowStart } from "./tui-helpers.ts";

export interface CatalogAppProps {
	readonly api?: CatalogApi;
	readonly token: string | null;
	readonly onInstall?: (entry: Entry) => Promise<string>;
	readonly onQuit?: () => void;
}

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
