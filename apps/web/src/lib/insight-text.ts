import type {
	AccountInsights,
	InsightDay,
	InsightRange,
	InsightSource,
} from "@updatenight/types/account-insights";

/** The words and the file of the Insights page, made from its numbers. */

const number = new Intl.NumberFormat("en-US");
export const count = (value: number) => number.format(value);
export const counted = (value: number, one: string, many: string) =>
	`${count(value)} ${value === 1 ? one : many}`;

export const RANGE_LABEL: Record<InsightRange, string> = {
	"7": "7 days",
	"30": "30 days",
	"90": "90 days",
	all: "All time",
};

export const SOURCE_LABEL: Record<InsightSource, string> = {
	feed: "Feed",
	links: "Other websites",
	newsletter: "Newsletter",
	other: "Other pages, or not known",
	profile: "Profiles",
	search: "Search",
};

const dayName = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
	year: "numeric",
});

/** A day of the counts ("2026-12-30") as people write it. */
export const dayText = (day: string) =>
	dayName.format(new Date(`${day}T00:00:00Z`));

const inRange = (range: InsightRange) =>
	range === "all" ? "so far" : `in the last ${range} days`;

type ViewsChange = NonNullable<AccountInsights["changes"]["views"]>;

function comparison(change: ViewsChange, range: InsightRange): string {
	const before = `the ${range} days before`;
	if (change.now === change.before) {
		return `, the same as in ${before}`;
	}
	if (change.percent === null) {
		return `, after none in ${before}`;
	}
	if (change.percent === 0) {
		return `, about the same as in ${before}`;
	}
	const more = change.percent > 0;
	return `, ${count(Math.abs(change.percent))}% ${more ? "more" : "fewer"} than in ${before}`;
}

function audienceText(
	audience: AccountInsights["audience"],
	own: boolean
): string {
	if (!audience) {
		return "";
	}
	const whom = own ? "you" : "them";
	if (audience.followers === audience.others) {
		return ` Half of the viewers follow ${whom}.`;
	}
	return audience.followers > audience.others
		? ` Most viewers follow ${whom}.`
		: ` Most viewers do not follow ${whom} yet.`;
}

/**
 * One or two plain sentences about the range: its views against the days
 * before, and who most viewers were. `own` is false for staff, who read
 * somebody else's.
 */
export function insightSummary(insights: AccountInsights, own = true): string {
	const { audience, changes, name, range, totals } = insights;
	const change = changes.views;
	const whose = own ? "Your" : `${name}'s`;
	const what = change?.postsOnly ? "posts" : "posts and profile";
	const views = change ? change.now : totals.views;
	if (views === 0) {
		const none = `${whose} ${what} got no views ${inRange(range)}`;
		return change && change.before > 0
			? `${none}, after ${count(change.before)} in the ${range} days before.`
			: `${none}.`;
	}
	const got = `${whose} ${what} got ${counted(views, "view", "views")} ${inRange(range)}`;
	return `${got}${change ? comparison(change, range) : ""}.${audienceText(audience, own)}`;
}

/** The line under a card: its change against the days before, or null. */
export function changeText(
	change: { before: number; now: number; percent: number | null } | null,
	range: InsightRange
): string | null {
	if (!change || range === "all") {
		return null;
	}
	const before = `the ${range} days before`;
	if (change.now === change.before) {
		return `Same as ${before}`;
	}
	if (change.percent === null) {
		return `${count(change.before)} in ${before}`;
	}
	const sign = change.percent > 0 ? "+" : "";
	return `${sign}${count(change.percent)}% vs ${before}`;
}

/** "+3", "-2" or "0". */
export const signed = (value: number) =>
	`${value > 0 ? "+" : ""}${count(value)}`;

interface CsvColumn {
	name: string;
	/** The day this count began; the days before stay empty, not zero. */
	since?: (insights: AccountInsights) => string | null;
	value: (day: InsightDay) => number;
}

const COUNTED = (insights: AccountInsights) => insights.countedSince;
const FOLLOWED = (insights: AccountInsights) => insights.followsSince;

const CSV_COLUMNS: CsvColumn[] = [
	{ name: "Post views", value: (day) => day.postViews },
	{ name: "Profile views", since: COUNTED, value: (day) => day.profileViews },
	{ name: "Viewers", value: (day) => day.viewers },
	{ name: "Likes", since: COUNTED, value: (day) => day.likes },
	{ name: "Replies", value: (day) => day.replies },
	{ name: "Shares", value: (day) => day.shares },
	{ name: "Followers", since: FOLLOWED, value: (day) => day.followers },
	{ name: "Follows", since: FOLLOWED, value: (day) => day.follows },
	{ name: "Unfollows", since: FOLLOWED, value: (day) => day.unfollows },
	{ name: "Link clicks", since: COUNTED, value: (day) => day.linkClicks },
];

/** The days of the range as a table file: dates and numbers only. */
export function insightsCsv(insights: AccountInsights): string {
	const rows = insights.days.map((day) => [
		day.date,
		...CSV_COLUMNS.map(({ since, value }) => {
			const first = since ? since(insights) : "";
			return first === null || day.date < first ? "" : String(value(day));
		}),
	]);
	const head = ["Date", ...CSV_COLUMNS.map((column) => column.name)];
	return `${[head, ...rows].map((row) => row.join(",")).join("\r\n")}\r\n`;
}

/** "updatenight-insights-2026-12-24-to-2026-12-30.csv" */
export function insightsFileName(insights: AccountInsights): string {
	const first = insights.days[0]?.date ?? "";
	const last = insights.days.at(-1)?.date ?? "";
	return `updatenight-insights-${first}-to-${last}.csv`;
}
