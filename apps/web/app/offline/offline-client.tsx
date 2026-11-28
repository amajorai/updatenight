"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { formatDistanceToNow } from "date-fns";
import { BookMarked, Layers, RefreshCw, Search, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { OFFLINE_PATH } from "@/src/lib/offline/config";
import { listSavedPages, type SavedPage } from "@/src/lib/offline/saved-pages";

const SHORTCUTS = [
	{ href: "/library", icon: BookMarked, label: "Saved" },
	{ href: "/cart", icon: Layers, label: "Stack" },
	{ href: "/search", icon: Search, label: "Search" },
] as const;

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
	const [online, setOnline] = useState(true);
	/** The page the visitor asked for, when this page stands in for it. */
	const [requested, setRequested] = useState<string | null>(null);

	useEffect(() => {
		const { pathname, search } = window.location;
		setRequested(pathname === OFFLINE_PATH ? null : `${pathname}${search}`);
		setOnline(navigator.onLine);
		const goOnline = () => setOnline(true);
		const goOffline = () => setOnline(false);
		window.addEventListener("online", goOnline);
		window.addEventListener("offline", goOffline);
		listSavedPages()
			.then(setPages)
			.catch(() => setPages([]));
		return () => {
			window.removeEventListener("online", goOnline);
			window.removeEventListener("offline", goOffline);
		};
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
						? "This page is not saved for offline."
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
					needs a connection the first time you open it. Connect to the internet
					and press Retry, or open one of the pages below.
				</p>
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
