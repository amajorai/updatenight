import { Img, Link, Text } from "@react-email/components";
import { DIGEST_COPY } from "./copy.ts";
import { Band, Block, Framed, label, pill } from "./parts-base.tsx";
import { COLOR, FONT } from "./theme.ts";
import type { DigestStory } from "./types.ts";

// The stories of an issue: the lead with its big picture, and the numbered
// list after it.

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
		<Band top={44}>
			<Text className="un-muted" style={label}>
				{kicker}
			</Text>
			{story.image ? (
				<div style={{ marginTop: "14px" }}>
					<Framed alt="" href={story.url} src={story.image} />
				</div>
			) : null}
			<Link href={story.url}>
				<Text
					className="un-ink un-lead-title"
					style={{
						color: COLOR.ink,
						fontFamily: FONT.serif,
						fontSize: "40px",
						fontWeight: 400,
						letterSpacing: "-0.01em",
						lineHeight: 1.06,
						margin: "22px 0 0",
					}}
				>
					{story.title}
				</Text>
			</Link>
			<Text
				className="un-muted"
				style={{
					color: COLOR.muted,
					fontFamily: FONT.sans,
					fontSize: "16px",
					lineHeight: "26px",
					margin: "14px 0 0",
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
							borderRadius: "20px",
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

function StoryRow({ index, story }: { index: number; story: DigestStory }) {
	return (
		<table
			border={0}
			cellPadding={0}
			cellSpacing={0}
			role="presentation"
			style={{ marginTop: "26px" }}
			width="100%"
		>
			<tbody>
				<tr>
					<td
						className="un-faint un-num"
						style={{
							color: COLOR.faint,
							fontFamily: FONT.serif,
							fontSize: "30px",
							lineHeight: "30px",
							verticalAlign: "top",
							width: "42px",
						}}
					>
						{index}
					</td>
					<td style={{ verticalAlign: "top" }}>
						<Link href={story.url}>
							<Text
								className="un-ink un-story-title"
								style={{
									color: COLOR.ink,
									fontFamily: FONT.serif,
									fontSize: "25px",
									fontWeight: 400,
									lineHeight: 1.14,
									margin: 0,
								}}
							>
								{story.title}
							</Text>
						</Link>
						<Text
							className="un-muted"
							style={{
								color: COLOR.muted,
								fontFamily: FONT.sans,
								fontSize: "15px",
								lineHeight: "23px",
								margin: "8px 0 0",
							}}
						>
							{story.summary}
						</Text>
						<Text
							className="un-faint"
							style={{ ...label, color: COLOR.faint, margin: "8px 0 0" }}
						>
							{sourceLine(story)}
						</Text>
					</td>
					{story.image ? (
						<td
							className="un-thumb-cell"
							style={{
								paddingLeft: "18px",
								verticalAlign: "top",
								width: "124px",
							}}
						>
							<div
								className="un-frame"
								style={{
									backgroundColor: COLOR.frame,
									borderRadius: "20px",
									padding: "5px",
								}}
							>
								<Link href={story.url}>
									<Img
										alt=""
										className="un-thumb"
										height={86}
										src={story.image}
										style={{
											borderRadius: "15px",
											display: "block",
											height: "86px",
											objectFit: "cover",
											width: "114px",
										}}
										width={114}
									/>
								</Link>
							</div>
						</td>
					) : null}
				</tr>
			</tbody>
		</table>
	);
}

/** The numbered stories. `startAt` is 2 when a lead story came first. */
export function StoryList({
	startAt = 1,
	stories,
}: {
	startAt?: number;
	stories: DigestStory[];
}) {
	return (
		<Band>
			{stories.map((story, offset) => (
				<StoryRow index={startAt + offset} key={story.url} story={story} />
			))}
		</Band>
	);
}
