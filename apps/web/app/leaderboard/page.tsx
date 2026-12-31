import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RailNote } from "@/src/components/community/rail-note";
import {
	pillClass,
	RULED,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { isNotFoundError } from "@/src/lib/api-error";
import { placeName } from "@/src/lib/names";
import { buildMetadata } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";
import {
	formatTokens,
	formatUsd,
	LEADERBOARD_PERIODS,
	LEADERBOARD_RANKS,
	type Leaderboard,
	type LeaderboardRow,
	leaderboardHref,
	leaderboardPeriod,
	leaderboardRank,
} from "@/src/lib/usage";
import { isUsageSyncOn } from "@/src/lib/usage-server";

export const metadata: Metadata = {
	...buildMetadata({
		title: placeName("/leaderboard"),
		description:
			"Builders ranked by the tokens and money they spend with Claude Code, Codex and Gemini CLI.",
		path: "/leaderboard",
	}),
	robots: NO_INDEX,
};

const BOARD_SIZE = 100;
const PERIOD_WORDS = {
	all: "of all time",
	day: "today",
	week: "this week",
} as const;

/** The board, or null while there is none; other failures go on. */
async function getBoard(query: URLSearchParams): Promise<Leaderboard | null> {
	try {
		return await serverFetch<Leaderboard>(
			`/api/usage/leaderboard?${query.toString()}`
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

function Row({
	rankBy,
	row,
}: {
	rankBy: "spend" | "tokens";
	row: LeaderboardRow;
}) {
	const profile = `/people/${encodeURIComponent(row.handle)}`;
	const tokens = formatTokens(row.tokens);
	const spend = formatUsd(row.costUsd);
	return (
		<li className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
			<span
				className={cn(
					"w-7 shrink-0 text-right text-[14px] tabular-nums",
					row.rank <= 3 ? "font-semibold text-foreground" : "text-foreground/60"
				)}
			>
				{row.rank}
			</span>
			<span aria-hidden="true" className="flex shrink-0">
				<UserAvatar
					className="size-10 bg-frame ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
					image={row.avatar}
					name={row.name || row.handle}
				/>
			</span>
			<div className="min-w-0 flex-1">
				<Link
					className="block truncate font-medium text-[15px] text-foreground hover:underline hover:underline-offset-4"
					href={profile}
				>
					{row.name || row.handle}
				</Link>
				<p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-foreground/60">
					<span className="truncate">@{row.handle}</span>
					<span aria-hidden="true">·</span>
					<span className="shrink-0">{row.topToolName}</span>
				</p>
			</div>
			<div className="shrink-0 text-right tabular-nums">
				<p className="font-medium text-[15px] text-foreground">
					{rankBy === "spend" ? spend : tokens}
				</p>
				<p className="mt-0.5 text-[13px] text-foreground/60">
					{rankBy === "spend" ? `${tokens} tokens` : spend}
				</p>
			</div>
		</li>
	);
}

/**
 * Builders ranked by the tokens or money they spent with coding agents, for
 * today, the last 7 days or all time. Only people who turned on both usage
 * sharing and the leaderboard in their account appear. While nobody is on
 * it the page does not exist, and neither does a link to it.
 */
export default async function LeaderboardPage({
	searchParams,
}: {
	searchParams: Promise<{ period?: string; rank?: string }>;
}) {
	if (!isUsageSyncOn()) {
		notFound();
	}
	const params = await searchParams;
	const rank = leaderboardRank(params.rank);
	const period = leaderboardPeriod(params.period);
	const board = await getBoard(
		new URLSearchParams({ limit: String(BOARD_SIZE), period, rank })
	);
	if (!board || board.count === 0) {
		notFound();
	}

	return (
		<NetworkLayout
			active="leaderboard"
			rightRail={
				<RailNote
					href="/account#token-usage"
					linkLabel="Turn on usage sharing"
					title="Get on the board"
				>
					Turn on usage sharing and the leaderboard in your account, then run{" "}
					<code className="font-mono text-[12.5px]">un usage --sync</code>.
				</RailNote>
			}
		>
			<div>
				<PageHeader
					subtitle="Tokens and spend with Claude Code, Codex and Gemini CLI."
					title={placeName("/leaderboard")}
				/>

				<nav
					aria-label="Leaderboard views"
					className="mt-8 flex flex-wrap items-center gap-1.5"
				>
					{LEADERBOARD_RANKS.map((tab) => (
						<Link
							aria-current={rank === tab.value ? "page" : undefined}
							className={pillClass(rank === tab.value)}
							href={leaderboardHref(tab.value, period)}
							key={tab.value}
						>
							{tab.label}
						</Link>
					))}
					<span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
					{LEADERBOARD_PERIODS.map((tab) => (
						<Link
							aria-current={period === tab.value ? "page" : undefined}
							className={pillClass(period === tab.value)}
							href={leaderboardHref(rank, tab.value)}
							key={tab.value}
						>
							{tab.label}
						</Link>
					))}
				</nav>

				<div className="mt-10 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>
						{rank === "spend" ? "Most spent" : "Most tokens"}{" "}
						{PERIOD_WORDS[period]}
					</h2>
					<span className={TAG}>
						{board.count} {board.count === 1 ? "builder" : "builders"}
					</span>
				</div>
				{board.items.length > 0 ? (
					<ol className={`${RULED} mt-4 divide-y divide-border`}>
						{board.items.map((row) => (
							<Row key={row.handle} rankBy={rank} row={row} />
						))}
					</ol>
				) : (
					<p className="mt-4 text-[14px] text-foreground/60">
						Nobody has synced {period === "day" ? "today" : "this week"} yet.{" "}
						<Link
							className="underline underline-offset-4"
							href={leaderboardHref(rank, "all")}
						>
							See all time
						</Link>
					</p>
				)}
			</div>
		</NetworkLayout>
	);
}
