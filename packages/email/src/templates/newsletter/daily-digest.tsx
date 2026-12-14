import { DEFAULT_SITE_URL } from "@updatenight/env/site";
import { BaseLayout } from "../../components/layout.tsx";
import { DIGEST_COPY } from "./copy.ts";
import { Cover, footerLinks, PartTitle, SponsorBlock } from "./parts.tsx";
import { StoryList } from "./parts-stories.tsx";
import { ToolLines } from "./parts-tools.tsx";
import type { DailyDigestProps } from "./types.ts";

/**
 * The daily issue for members: a night cover, the stories of the day as a
 * numbered list and the new tools as short lines. Made to be read in two
 * minutes, so it has no lead story and no picture cards.
 */
export function DailyDigestEmail({
	dateLabel,
	headline,
	links,
	pixelUrl,
	postalAddress,
	preview,
	siteUrl = DEFAULT_SITE_URL,
	sponsor,
	stories,
	tools,
	trending,
}: DailyDigestProps) {
	const count = stories.length === 1 ? "1 story" : `${stories.length} stories`;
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
				reason: DIGEST_COPY.daily.reason,
				...(pixelUrl ? { pixelUrl } : {}),
				...(postalAddress ? { postalAddress } : {}),
			}}
			homeLink={false}
			preview={preview || headline}
			siteUrl={siteUrl}
		>
			<Cover
				edition={DIGEST_COPY.daily.edition}
				headline={headline}
				meta={[dateLabel, count, "2 minute read"]}
				tone="night"
			/>
			{stories.length > 0 ? (
				<>
					<PartTitle link={newsLink} title={DIGEST_COPY.daily.storiesTitle} />
					<StoryList stories={stories} />
				</>
			) : null}
			{sponsor ? <SponsorBlock sponsor={sponsor} /> : null}
			{tools.length > 0 ? (
				<>
					<PartTitle
						link={directoryLink}
						title={DIGEST_COPY.daily.toolsTitle}
					/>
					<ToolLines tools={tools} />
				</>
			) : null}
			{trending && trending.length > 0 ? (
				<>
					<PartTitle title={DIGEST_COPY.trendingTitle} />
					<ToolLines tools={trending} />
				</>
			) : null}
		</BaseLayout>
	);
}
