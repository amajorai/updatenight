import {
	Cover,
	Footer,
	LeadStory,
	PartTitle,
	Shell,
	SponsorBlock,
	StoryList,
	ToolGrid,
	ToolLines,
	UpgradeBlock,
} from "./parts.tsx";
import type { WeeklyDigestProps } from "./types.ts";

const SITE = "https://app.updatenight.com";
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
	headline,
	issue,
	lead,
	links,
	pixelUrl,
	postalAddress,
	rangeLabel,
	sponsor,
	stories,
	storiesRead,
	tools,
	trending,
	upgrade,
}: WeeklyDigestProps) {
	const picked = stories.length + 1;
	const meta = [rangeLabel];
	if (storiesRead) {
		meta.push(`${storiesRead} stories read, ${picked} worth your time`);
	}
	meta.push(`${readMinutes(stories.length + tools.length)} minute read`);

	return (
		<Shell preview={headline}>
			<Cover
				edition={`Weekly, No. ${issue}`}
				headline={headline}
				meta={meta}
				tone="yellow"
			/>
			<LeadStory kicker="The big one" story={lead} />
			{stories.length > 0 ? (
				<>
					<PartTitle
						link={{ href: `${SITE}/news`, label: "All the news" }}
						title="Also this week"
					/>
					<StoryList startAt={2} stories={stories} />
				</>
			) : null}
			{sponsor ? <SponsorBlock sponsor={sponsor} /> : null}
			{tools.length > 0 ? (
				<>
					<PartTitle
						link={{ href: `${SITE}/directory`, label: "The directory" }}
						title="Tools of the week"
					/>
					<ToolGrid tools={tools} />
				</>
			) : null}
			{trending && trending.length > 0 ? (
				<>
					<PartTitle title="People are talking about" />
					<ToolLines tools={trending} />
				</>
			) : null}
			{upgrade ? <UpgradeBlock upgrade={upgrade} /> : null}
			<Footer
				links={links}
				pixelUrl={pixelUrl}
				postalAddress={postalAddress}
				reason="You get the weekly because you signed up at updatenight.com."
			/>
		</Shell>
	);
}
