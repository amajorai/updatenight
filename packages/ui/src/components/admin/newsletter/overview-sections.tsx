"use client";

import type {
	AdminNewsletterOverview,
	NewsletterAutomation,
	SubscriberSource,
} from "@updatenight/types/newsletter";
import { SUBSCRIBER_SOURCES } from "@updatenight/types/newsletter";
import {
	AdminNotice,
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { GrowthChart } from "./growth-chart";
import {
	asSentence,
	formatChange,
	formatCount,
	formatRate,
	growthChange,
	hourLabel,
	leftWithin,
	plural,
	recentRates,
	SOURCE_LABEL,
	SUBSCRIBER_STATUS_LABEL,
	TEST_MAIL_PUBLIC_OFF,
	weekdayName,
	zoneName,
} from "./newsletter-format";
import { NumberRow as Row, RowsPanel, StatCard } from "./newsletter-parts";

/** How many sent issues the rate cards average. */
const RATE_ISSUES = 4;
const WEEK = 7;
const MONTH = 30;

function changeLine(overview: AdminNewsletterOverview): string {
	const week = growthChange(overview.growth, WEEK);
	const month = growthChange(overview.growth, MONTH);
	if (week === null || month === null) {
		return "Not enough days to compare yet";
	}
	return `${formatChange(week)} in 7 days, ${formatChange(month)} in 30 days`;
}

/** The numbers Substack puts first: readers, paid readers, rates, leavers. */
export function NewsletterStats({
	overview,
}: {
	overview: AdminNewsletterOverview;
}) {
	const rates = recentRates(overview.issues, RATE_ISSUES);
	const rateDetail =
		rates.issues === 0
			? "No issue has been sent yet"
			: `Last ${plural(rates.issues, "sent issue")}`;
	return (
		<div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
			<div className="col-span-2 lg:col-span-1">
				<StatCard
					detail={changeLine(overview)}
					label="Active readers"
					value={formatCount(overview.counts.active)}
				/>
			</div>
			<StatCard
				detail={`Paid plans with the daily on. ${formatCount(overview.counts.weekly)} get the weekly.`}
				label="Daily readers"
				value={formatCount(overview.counts.daily)}
			/>
			<StatCard
				detail={rateDetail}
				label="Open rate"
				value={formatRate(rates.open)}
			/>
			<StatCard
				detail={rateDetail}
				label="Click rate"
				value={formatRate(rates.click)}
			/>
			<StatCard
				detail="Unsubscribed, bounced or marked as spam in 30 days"
				label="Left"
				value={formatCount(leftWithin(overview.growth, MONTH))}
			/>
		</div>
	);
}

/** The growth chart, and where the readers came from and went. */
export function GrowthSection({
	overview,
}: {
	overview: AdminNewsletterOverview;
}) {
	const { counts, sources } = overview;
	const activeSources = SUBSCRIBER_SOURCES.filter(
		(source: SubscriberSource) => sources[source] > 0
	);
	return (
		<AdminSection
			description="Readers at the end of each day of the last 90 days. A reader counts from the day the address was confirmed."
			title="Subscriber growth"
		>
			<div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
				<AdminPanel>
					<GrowthChart growth={overview.growth} />
				</AdminPanel>
				<RowsPanel className="py-4">
					<h3 className="pb-1 font-medium text-[15px] text-foreground">
						Where active readers came from
					</h3>
					{activeSources.length === 0 ? (
						<p className="py-2.5 text-[15px] text-foreground/60">
							No active readers yet.
						</p>
					) : (
						activeSources.map((source) => (
							<Row
								key={source}
								label={SOURCE_LABEL[source]}
								value={formatCount(sources[source])}
							/>
						))
					)}
					<h3 className="pt-4 pb-1 font-medium text-[15px] text-foreground">
						Everyone else on the list
					</h3>
					<Row
						label={SUBSCRIBER_STATUS_LABEL.pending}
						value={formatCount(counts.pending)}
					/>
					<Row
						label={SUBSCRIBER_STATUS_LABEL.unsubscribed}
						value={formatCount(counts.unsubscribed)}
					/>
					<Row
						label={SUBSCRIBER_STATUS_LABEL.bounced}
						value={formatCount(counts.bounced)}
					/>
					<Row
						label={SUBSCRIBER_STATUS_LABEL.complained}
						value={formatCount(counts.complained)}
					/>
				</RowsPanel>
			</div>
		</AdminSection>
	);
}

function automationNotice(automation: NewsletterAutomation) {
	if (automation.sendBlockedBy.length > 0) {
		return (
			<AdminNotice tone="warning">
				<span className="font-medium">
					Nothing is delivered to readers right now.
				</span>
				<span className="mt-1 block">
					{automation.sendBlockedBy.map(asSentence).join(" ")}
				</span>
				{!automation.publicEnabled && (
					<span className="mt-1 block">{TEST_MAIL_PUBLIC_OFF}</span>
				)}
			</AdminNotice>
		);
	}
	if (!automation.enabled) {
		return (
			<AdminNotice>
				Off: the server makes no issue on its own. Make a draft below and send
				it by hand.
			</AdminNotice>
		);
	}
	return (
		<AdminNotice tone="success">
			On: each issue is made and sent at its time.
		</AdminNotice>
	);
}

/** Whether the server makes and sends issues, when, and from which address. */
export function AutomationSection({
	automation,
	next,
}: {
	automation: NewsletterAutomation;
	next: AdminNewsletterOverview["next"];
}) {
	// The schedule is in the newsletter's zone, the next sends in the viewer's.
	const place = `${zoneName(automation.timezone)} time`;
	return (
		<AdminSection title="Automation">
			<div className="flex flex-col gap-3">
				{automationNotice(automation)}
				<RowsPanel>
					<Row
						label="Weekly digest, free"
						value={`${weekdayName(automation.weeklyDay)}s at ${hourLabel(automation.weeklyHour)}, ${place}`}
					/>
					<Row
						label="Daily digest, paid plans"
						value={`Every day at ${hourLabel(automation.dailyHour)}, ${place}`}
					/>
					<Row
						label="Next weekly"
						value={
							<LocalTime
								format="dateTime"
								value={next.weekly}
								zoneName="long"
							/>
						}
					/>
					<Row
						label="Next daily"
						value={
							<LocalTime format="dateTime" value={next.daily} zoneName="long" />
						}
					/>
					{next["for-you"] && (
						<Row
							label="Next For You"
							value={
								<LocalTime
									format="dateTime"
									value={next["for-you"]}
									zoneName="long"
								/>
							}
						/>
					)}
					<Row label="Sender" value={automation.from} />
				</RowsPanel>
			</div>
		</AdminSection>
	);
}
