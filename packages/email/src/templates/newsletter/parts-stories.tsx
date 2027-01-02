import { Link, Text } from "@react-email/components";
import { PillButton } from "../../components/button.tsx";
import { Card } from "../../components/cards.tsx";
import { Content } from "../../components/layout.tsx";
import { DIGEST_COPY } from "./copy.ts";
import { ButtonRow, Frame, Framed, label } from "./parts-base.tsx";
import { COLOR, FONT } from "./theme.ts";
import type { DigestStory } from "./types.ts";

// The stories of an issue: the lead with its big picture, and the numbered
// story cards after it (the shared Card of every list in our mail).

function sourceLine(story: DigestStory): string {
	return story.category
		? `${story.sourceName}  ·  ${story.category}`
		: story.sourceName;
}

/** The story of the issue: big picture, serif headline, why it matters. */
export function LeadStory({
	kicker,
	story,
}: {
	kicker: string;
	story: DigestStory;
}) {
	return (
		<Content top={40}>
			<Text className="un-muted" style={label}>
				{kicker}
			</Text>
			{story.image ? (
				<Framed
					above={14}
					href={story.url}
					label={story.title}
					src={story.image}
				/>
			) : null}
			<Text
				className="un-ink un-lead-title"
				style={{
					color: COLOR.ink,
					fontFamily: FONT.serif,
					fontSize: "34px",
					fontWeight: 400,
					letterSpacing: "-0.01em",
					lineHeight: "37px",
					margin: "20px 0 0",
				}}
			>
				<Link className="un-ink" href={story.url} style={{ color: COLOR.ink }}>
					{story.title}
				</Link>
			</Text>
			<Text
				className="un-muted"
				style={{
					color: COLOR.muted,
					fontFamily: FONT.sans,
					fontSize: "16px",
					lineHeight: "26px",
					margin: "12px 0 0",
				}}
			>
				{story.summary}
			</Text>
			{story.whyItMatters ? (
				<Frame above={18} padding="16px 20px 18px" radius={18}>
					<Text className="un-muted" style={label}>
						{DIGEST_COPY.whyItMatters}
					</Text>
					<Text
						className="un-ink"
						style={{
							color: COLOR.ink,
							fontFamily: FONT.sans,
							fontSize: "15px",
							lineHeight: "24px",
							margin: "4px 0 0",
						}}
					>
						{story.whyItMatters}
					</Text>
				</Frame>
			) : null}
			<ButtonRow
				above={20}
				button={
					<PillButton
						background={COLOR.ink}
						color={COLOR.page}
						href={story.url}
						kind="small"
						tone="un-btn"
					>
						{DIGEST_COPY.readStory}
					</PillButton>
				}
				note={
					<Text className="un-faint" style={{ ...label, color: COLOR.faint }}>
						{sourceLine(story)}
					</Text>
				}
			/>
		</Content>
	);
}

/** The numbered story cards. `startAt` is 2 when a lead story came first. */
export function StoryList({
	startAt = 1,
	stories,
}: {
	startAt?: number;
	stories: DigestStory[];
}) {
	return (
		<Content top={8}>
			{stories.map((story, offset) => (
				<Card
					body={story.summary}
					first={offset === 0}
					href={story.url}
					index={startAt + offset}
					key={story.url}
					meta={sourceLine(story)}
					title={story.title}
					{...(story.image ? { image: story.image } : {})}
				/>
			))}
		</Content>
	);
}
