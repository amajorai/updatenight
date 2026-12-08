import { Img, Link, Text } from "@react-email/components";
import { DIGEST_COPY } from "./copy.ts";
import { Band, Block, label } from "./parts-base.tsx";
import { COLOR, FONT } from "./theme.ts";
import type { DigestForYou } from "./types.ts";

// "Picked for you": the few stories and tools of an issue closest to one
// reader's topics and saves, each with the reason it was picked. Everyone
// without picks (a reader without an account, or one we know nothing about)
// gets the issue without this block, which is the general issue.

const DOT = "●";
// The brand yellow, a few steps deeper so the dot reads on the soft frame.
const DOT_COLOR = "#E9B500";

/** One picked item: the reason, the name, one line, and a small picture. */
function PickedRow({
	image,
	line,
	name,
	note,
	reason,
	url,
}: {
	image?: string;
	line: string;
	name: string;
	note?: string;
	reason?: string;
	url: string;
}) {
	return (
		<table
			border={0}
			cellPadding={0}
			cellSpacing={0}
			role="presentation"
			style={{ marginTop: "18px" }}
			width="100%"
		>
			<tbody>
				<tr>
					<td style={{ verticalAlign: "top" }}>
						{reason ? (
							<Text
								className="un-faint"
								style={{ ...label, color: COLOR.faint, margin: "0 0 4px" }}
							>
								<span style={{ color: DOT_COLOR }}>{DOT}</span>
								{` ${reason}`}
							</Text>
						) : null}
						<Link href={url}>
							<Text
								className="un-ink"
								style={{
									color: COLOR.ink,
									fontFamily: FONT.sans,
									fontSize: "16px",
									fontWeight: 600,
									letterSpacing: "-0.01em",
									lineHeight: "22px",
									margin: 0,
								}}
							>
								{name}
								{note ? (
									<span
										className="un-faint"
										style={{
											color: COLOR.faint,
											fontSize: "13px",
											fontWeight: 500,
										}}
									>
										{`  ${note}`}
									</span>
								) : null}
							</Text>
						</Link>
						<Text
							className="un-muted"
							style={{
								color: COLOR.muted,
								fontFamily: FONT.sans,
								fontSize: "14px",
								lineHeight: "21px",
								margin: "2px 0 0",
							}}
						>
							{line}
						</Text>
					</td>
					{image ? (
						<td
							className="un-thumb-cell"
							style={{
								paddingLeft: "16px",
								verticalAlign: "top",
								width: "92px",
							}}
						>
							<Link href={url}>
								<Img
									alt=""
									className="un-thumb"
									height={58}
									src={image}
									style={{
										borderRadius: "12px",
										display: "block",
										height: "58px",
										objectFit: "cover",
										width: "78px",
									}}
									width={78}
								/>
							</Link>
						</td>
					) : null}
				</tr>
			</tbody>
		</table>
	);
}

/**
 * The block itself: a soft frame with the title, what the picks lean on,
 * and the picked stories and tools, each marked with a yellow dot.
 */
export function ForYouBlock({ forYou }: { forYou: DigestForYou }) {
	const { basis, stories, tools, topicsUrl } = forYou;
	if (stories.length + tools.length === 0) {
		return null;
	}
	return (
		<Band top={56}>
			<Block
				className="un-frame un-block"
				style={{
					backgroundColor: COLOR.frame,
					borderRadius: "24px",
					padding: "22px 24px 26px",
				}}
			>
				<table
					border={0}
					cellPadding={0}
					cellSpacing={0}
					role="presentation"
					width="100%"
				>
					<tbody>
						<tr>
							<td style={{ verticalAlign: "bottom" }}>
								<Text
									className="un-ink un-block-title"
									style={{
										color: COLOR.ink,
										fontFamily: FONT.serif,
										fontSize: "34px",
										fontWeight: 400,
										lineHeight: 1.05,
										margin: 0,
									}}
								>
									{DIGEST_COPY.forYou.title}
								</Text>
							</td>
							{topicsUrl ? (
								<td align="right" style={{ verticalAlign: "bottom" }}>
									<Link
										className="un-muted"
										href={topicsUrl}
										style={{ ...label, lineHeight: "30px" }}
									>
										{DIGEST_COPY.forYou.change}
									</Link>
								</td>
							) : null}
						</tr>
					</tbody>
				</table>
				<Text className="un-muted" style={{ ...label, margin: "6px 0 0" }}>
					{basis || DIGEST_COPY.forYou.basis}
				</Text>
				{stories.map((story) => (
					<PickedRow
						image={story.image}
						key={story.url}
						line={story.summary}
						name={story.title}
						note={story.sourceName}
						reason={story.reason}
						url={story.url}
					/>
				))}
				{tools.map((tool) => (
					<PickedRow
						image={tool.image}
						key={tool.url}
						line={tool.tagline}
						name={tool.name}
						note={tool.note ?? tool.kindLabel}
						reason={tool.reason}
						url={tool.url}
					/>
				))}
			</Block>
		</Band>
	);
}
