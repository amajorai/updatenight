import { DEFAULT_SITE_URL } from "@updatenight/env/site";
import { BaseLayout } from "../../components/layout.tsx";
import { DIGEST_COPY } from "./copy.ts";
import {
	Cover,
	footerLinks,
	PartTitle,
	SponsorBlock,
	UpgradeBlock,
} from "./parts.tsx";
import { IssuePicture } from "./parts-base.tsx";
import { LeadStory, StoryList } from "./parts-stories.tsx";
import { ToolGrid, ToolLines } from "./parts-tools.tsx";
import type { WeeklyDigestProps } from "./types.ts";

// A reader takes about a minute for the lead and 20 seconds for each line.
const LEAD_SECONDS = 60;
const LINE_SECONDS = 20;
const SECONDS_PER_MINUTE = 60;

function readMinutes(lines: number): number {
	return Math.max(
		1,
		Math.round((LEAD_SECONDS + lines * LINE_SECONDS) / SECONDS_PER_MINUTE)
	);
}

/**
 * The free weekly issue: the week in one sentence on a yellow cover, the big
 * story with its picture, the other stories as a numbered list, then the
 * tools of the week.
 */
export function WeeklyDigestEmail({
	banner,
	headline,
	issue,
	lead,
	links,
	pixelUrl,
	postalAddress,
	preview,
	rangeLabel,
	siteUrl = DEFAULT_SITE_URL,
	sponsor,
	stories,
	storiesRead,
	tools,
	trending,
	upgrade,
}: WeeklyDigestProps) {
	const picked = stories.length + (lead ? 1 : 0);
	const meta = [rangeLabel];
	if (storiesRead) {
		meta.push(`${storiesRead} stories read, ${picked} worth your time`);
	}
	meta.push(`${readMinutes(stories.length + tools.length)} minute read`);
	const newsLink = links.newsUrl
		? { href: links.newsUrl, label: DIGEST_COPY.allNews }
		: undefined;
	const directoryLink = links.directoryUrl
		? { href: links.directoryUrl, label: DIGEST_COPY.directory }
		: undefined;

	return (
		<BaseLayout
			footer={{
				links: footerLinks(links),
				reason: DIGEST_COPY.weekly.reason,
				...(pixelUrl ? { pixelUrl } : {}),
				...(postalAddress ? { postalAddress } : {}),
			}}
			homeLink={false}
			preview={preview || headline}
			siteUrl={siteUrl}
		>
			{banner ? <IssuePicture banner={banner} /> : null}
			<Cover
				edition={
					issue
						? `${DIGEST_COPY.weekly.edition}, No. ${issue}`
						: DIGEST_COPY.weekly.edition
				}
				headline={headline}
				meta={meta}
				tone="yellow"
			/>
			{lead ? <LeadStory kicker={DIGEST_COPY.leadKicker} story={lead} /> : null}
			{stories.length > 0 ? (
				<>
					<PartTitle
						link={newsLink}
						title={
							lead
								? DIGEST_COPY.weekly.alsoTitle
								: DIGEST_COPY.weekly.storiesTitle
						}
					/>
					<StoryList startAt={lead ? 2 : 1} stories={stories} />
				</>
			) : null}
			{sponsor ? <SponsorBlock sponsor={sponsor} /> : null}
			{tools.length > 0 ? (
				<>
					<PartTitle
						link={directoryLink}
						title={DIGEST_COPY.weekly.toolsTitle}
					/>
					<ToolGrid tools={tools} />
				</>
			) : null}
			{trending && trending.length > 0 ? (
				<>
					<PartTitle title={DIGEST_COPY.trendingTitle} />
					<ToolLines tools={trending} />
				</>
			) : null}
			{upgrade ? <UpgradeBlock upgrade={upgrade} /> : null}
		</BaseLayout>
	);
}
