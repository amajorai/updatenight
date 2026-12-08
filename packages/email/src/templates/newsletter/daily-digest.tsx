import { DIGEST_COPY } from "./copy.ts";
import { Cover, Footer, PartTitle, SponsorBlock } from "./parts.tsx";
import { Shell } from "./parts-base.tsx";
import { ForYouBlock } from "./parts-for-you.tsx";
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
	forYou,
	headline,
	links,
	pixelUrl,
	postalAddress,
	preview,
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
		<Shell preview={preview || headline}>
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
			{/* A reader's own picks come after the stories everyone gets. */}
			{forYou ? <ForYouBlock forYou={forYou} /> : null}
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
			<Footer
				links={links}
				pixelUrl={pixelUrl}
				postalAddress={postalAddress}
				reason={DIGEST_COPY.daily.reason}
			/>
		</Shell>
	);
}
