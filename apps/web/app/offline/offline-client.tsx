"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { formatDistanceToNow } from "date-fns";
import { Blocks, BookMarked, RefreshCw, Search, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { OfflineCatalogView } from "@/src/components/offline/offline-catalog";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { type CatalogView, catalogViewFor } from "@/src/lib/offline/catalog";
import { OFFLINE_PATH } from "@/src/lib/offline/config";
import { listSavedPages, type SavedPage } from "@/src/lib/offline/saved-pages";
import { useOnline } from "@/src/lib/offline/use-online";

const SHORTCUTS = [
	{ href: "/library", icon: BookMarked, label: "Saved" },
	{ href: "/stacks/yours", icon: Blocks, label: "Your stack" },
	{ href: "/search", icon: Search, label: "Search" },
] as const;

const STAND_IN_SUBTITLE = {
	catalog: "Showing the copy of the catalog saved on this device.",
	plain: "This page is not saved for offline.",
} as const;

function savedAgo(cachedAt: number): string {
	if (cachedAt <= 0) {
		return "";
	}
	return `Saved ${formatDistanceToNow(cachedAt, { addSuffix: true })}`;
}

function SavedPageList({ pages }: { pages: SavedPage[] | null }) {
	if (pages === null) {
		return (
			<p className="py-6 text-foreground/45 text-sm">
				Looking for saved pages…
			</p>
		);
	}
	if (pages.length === 0) {
		return (
			<p className="rounded-xl border border-foreground/[0.06] px-4 py-6 text-foreground/55 text-sm">
				No pages are saved on this device yet. Pages you open while you are
				online are kept here for 7 days.
			</p>
		);
	}
	return (
		<ul className="divide-y divide-foreground/[0.06] overflow-hidden rounded-xl border border-foreground/[0.06]">
			{pages.map((page) => (
				<li key={page.url}>
					{/* A plain link on purpose: a full page load is what works offline. */}
					<a
						className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.04] focus-visible:outline-none"
						href={page.path}
					>
						<span className="min-w-0">
							<span className="block truncate font-medium text-foreground text-sm">
								{page.title}
							</span>
							<span className="block truncate text-foreground/45 text-xs">
								{page.path}
							</span>
						</span>
						<span className="shrink-0 text-foreground/40 text-xs">
							{savedAgo(page.cachedAt)}
						</span>
					</a>
				</li>
			))}
		</ul>
	);
}

export function OfflineClient() {
	const [pages, setPages] = useState<SavedPage[] | null>(null);
	const online = useOnline();
	/** The page the visitor asked for, when this page stands in for it. */
	const [requested, setRequested] = useState<string | null>(null);
	/** What the catalog copy of this device can show in its place. */
	const [view, setView] = useState<CatalogView | null>(null);

	useEffect(() => {
		const { pathname, search } = window.location;
		const standIn = pathname !== OFFLINE_PATH;
		setRequested(standIn ? `${pathname}${search}` : null);
		setView(standIn ? catalogViewFor(pathname, search) : null);
		listSavedPages()
			.then(setPages)
			.catch(() => setPages([]));
	}, []);

	const standsIn = requested !== null;
	const offline = standsIn || !online;

	return (
		<PageShell width="narrow">
			<PageHeader
				actions={
					offline ? (
						<Button
							onClick={() => window.location.reload()}
							size="sm"
							type="button"
						>
							<RefreshCw aria-hidden="true" className="size-3.5" />
							Retry
						</Button>
					) : undefined
				}
				className="mb-8"
				eyebrow={
					offline ? (
						<span className="inline-flex items-center gap-1.5">
							<WifiOff aria-hidden="true" className="size-3.5" />
							Offline
						</span>
					) : undefined
				}
				subtitle={
					standsIn
						? STAND_IN_SUBTITLE[view ? "catalog" : "plain"]
						: "Pages saved on this device open without a connection."
				}
				title={offline ? "You're offline" : "Offline pages"}
			/>

			{standsIn && (
				<p
					className="mb-6 text-foreground/55 text-sm"
					data-testid="offline-requested"
				>
					<span className="break-all font-medium text-foreground/80">
						{requested}
					</span>{" "}
					{view
						? "is not saved on this device. Below is what the saved copy of the catalog holds. Connect to the internet and press Retry for the full page."
						: "needs a connection the first time you open it. Connect to the internet and press Retry, or open one of the pages below."}
				</p>
			)}

			{view && (
				<div className="mb-8">
					<OfflineCatalogView view={view} />
				</div>
			)}

			<div className="mb-8 flex flex-wrap gap-2">
				{SHORTCUTS.map(({ href, icon: Icon, label }) => (
					<a
						className={buttonVariants({ size: "sm", variant: "outline" })}
						href={href}
						key={href}
					>
						<Icon aria-hidden="true" className="size-3.5" />
						{label}
					</a>
				))}
			</div>

			<h2 className="mb-3 font-medium text-foreground text-sm">
				Pages you opened before
			</h2>
			<SavedPageList pages={pages} />
		</PageShell>
	);
}
