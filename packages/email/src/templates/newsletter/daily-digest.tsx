import {
	Cover,
	Footer,
	PartTitle,
	Shell,
	SponsorBlock,
	StoryList,
	ToolLines,
} from "./parts.tsx";
import type { DailyDigestProps } from "./types.ts";

const SITE = "https://app.updatenight.com";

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
	sponsor,
	stories,
	tools,
}: DailyDigestProps) {
	const count = stories.length === 1 ? "1 story" : `${stories.length} stories`;

	return (
		<Shell preview={headline}>
			<Cover
				edition="Daily"
				headline={headline}
				meta={[dateLabel, count, "2 minute read"]}
				tone="night"
			/>
			<PartTitle
				link={{ href: `${SITE}/news`, label: "All the news" }}
				title="Today"
			/>
			<StoryList stories={stories} />
			{sponsor ? <SponsorBlock sponsor={sponsor} /> : null}
			{tools.length > 0 ? (
				<>
					<PartTitle
						link={{ href: `${SITE}/directory`, label: "The directory" }}
						title="New in the directory"
					/>
					<ToolLines tools={tools} />
				</>
			) : null}
			<Footer
				links={links}
				pixelUrl={pixelUrl}
				postalAddress={postalAddress}
				reason="You get the daily as a member of Update Night. Thank you for keeping it running."
			/>
		</Shell>
	);
}
