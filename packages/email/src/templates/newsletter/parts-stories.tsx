import { Link, Text } from "@react-email/components";
import { Card } from "../../components/cards.tsx";
import { DIGEST_COPY } from "./copy.ts";
import { Band, Block, Framed, label, pill } from "./parts-base.tsx";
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
		<Band top={40}>
			<Text className="un-muted" style={label}>
				{kicker}
			</Text>
			{story.image ? (
				<div style={{ marginTop: "14px" }}>
					<Framed href={story.url} label={story.title} src={story.image} />
				</div>
			) : null}
			<Text
				className="un-ink un-lead-title"
				style={{
					color: COLOR.ink,
					fontFamily: FONT.serif,
					fontSize: "34px",
					fontWeight: 400,
					letterSpacing: "-0.01em",
					lineHeight: 1.08,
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
				<div style={{ marginTop: "18px" }}>
					<Block
						className="un-frame"
						style={{
							backgroundColor: COLOR.frame,
							borderRadius: "18px",
							padding: "16px 20px 18px",
						}}
					>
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
					</Block>
				</div>
			) : null}
			<table
				border={0}
				cellPadding={0}
				cellSpacing={0}
				role="presentation"
				style={{ marginTop: "20px" }}
			>
				<tbody>
					<tr>
						<td>
							<Link className="un-btn" href={story.url} style={pill}>
								{DIGEST_COPY.readStory}
							</Link>
						</td>
						<td style={{ paddingLeft: "14px" }}>
							<Text
								className="un-faint"
								style={{ ...label, color: COLOR.faint }}
							>
								{sourceLine(story)}
							</Text>
						</td>
					</tr>
				</tbody>
			</table>
		</Band>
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
		<Band top={8}>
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
		</Band>
	);
}
