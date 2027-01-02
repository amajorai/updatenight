import { Link, Text } from "@react-email/components";
import { Fragment } from "react";
import { Block, IfDrawn, LinkedPicture } from "../../components/box.tsx";
import { Card } from "../../components/cards.tsx";
import { Content } from "../../components/layout.tsx";
import { Mso } from "../../components/mso.tsx";
import { COLUMN_WIDTH, Frame, label } from "./parts-base.tsx";
import { COLOR, FONT } from "./theme.ts";
import type { DigestTool } from "./types.ts";

// Tools of an issue: picture cards two to a row that fall into one column
// on a phone, or short rows in a soft block.

const GAP = 12;
const CARD_FRAME = 6;
/** Two cards and the gap fill the column of a 600px mail. */
const CARD_MAX = (COLUMN_WIDTH - GAP) / 2;

function toolLabel(tool: DigestTool): string {
	return tool.note ? `${tool.kindLabel}  ·  ${tool.note}` : tool.kindLabel;
}

/** The widest a card gets with the gap on its right, which only a left one has. */
function cardWidth(left: boolean): number {
	return left ? CARD_MAX + GAP : CARD_MAX;
}

/**
 * One picture card. It is an inline block with a max width, so two sit side
 * by side in a 600px mail and one fills the row on a phone, also in mail
 * apps that read no <style>. The gap is the padding of a cell, and the line
 * height starts again there, or Word cuts the picture to the 0 of the grid.
 */
function ToolCard({ left, tool }: { left: boolean; tool: DigestTool }) {
	return (
		<div
			className="un-col"
			style={{
				display: "inline-block",
				maxWidth: `${cardWidth(left)}px`,
				verticalAlign: "top",
				width: "100%",
			}}
		>
			<Block
				className="un-col-gap"
				style={{
					lineHeight: "normal",
					padding: `${GAP}px ${left ? GAP : 0}px 0 0`,
				}}
			>
				<Frame padding={`${CARD_FRAME}px`} radius={20}>
					{tool.image ? (
						<IfDrawn src={tool.image}>
							<LinkedPicture
								href={tool.url}
								label={tool.name}
								radius={14}
								src={tool.image}
								width={CARD_MAX - 2 * CARD_FRAME}
							/>
						</IfDrawn>
					) : null}
					<Block style={{ padding: "12px 10px 10px" }}>
						<Text className="un-faint" style={{ ...label, color: COLOR.faint }}>
							{toolLabel(tool)}
						</Text>
						<Text
							className="un-ink"
							style={{
								color: COLOR.ink,
								fontFamily: FONT.sans,
								fontSize: "17px",
								fontWeight: 600,
								letterSpacing: "-0.01em",
								lineHeight: "22px",
								margin: "4px 0 0",
							}}
						>
							<Link
								className="un-ink"
								href={tool.url}
								style={{ color: COLOR.ink }}
							>
								{tool.name}
							</Link>
						</Text>
						<Text
							className="un-muted"
							style={{
								color: COLOR.muted,
								fontFamily: FONT.sans,
								fontSize: "14px",
								lineHeight: "21px",
								margin: "4px 0 0",
							}}
						>
							{tool.tagline}
						</Text>
					</Block>
				</Frame>
			</Block>
		</div>
	);
}

const MSO_GRID_OPEN = `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="${COLUMN_WIDTH}"><tr>`;

/** What Word needs before a card: a cell, in a new row for each left card. */
function msoCellOpen(index: number): string {
	const left = index % 2 === 0;
	const row = left && index > 0 ? "</tr><tr>" : "";
	return `${row}<td width="${cardWidth(left)}" valign="top">`;
}

/**
 * Tools as picture cards, two to a row, one to a row on a phone. Word knows
 * no inline block, so it gets a table with a cell for each card.
 */
export function ToolGrid({ tools }: { tools: DigestTool[] }) {
	return (
		<Content top={4}>
			<div style={{ fontSize: 0, lineHeight: 0 }}>
				<Mso html={MSO_GRID_OPEN} />
				{tools.map((tool, index) => (
					<Fragment key={tool.url}>
						<Mso html={msoCellOpen(index)} />
						<ToolCard left={index % 2 === 0} tool={tool} />
						<Mso html="</td>" />
					</Fragment>
				))}
				<Mso html="</tr></table>" />
			</div>
		</Content>
	);
}

/** Tools as short rows in one soft block: the daily list and the trending one. */
export function ToolLines({ tools }: { tools: DigestTool[] }) {
	return (
		<Content top={16}>
			<Frame className="un-block" padding="20px 22px 22px" radius={20}>
				{tools.map((tool, index) => (
					<Card
						body={tool.tagline}
						first={index === 0}
						href={tool.url}
						key={tool.url}
						label={toolLabel(tool)}
						title={tool.name}
						variant="item"
						{...(tool.image ? { image: tool.image } : {})}
					/>
				))}
			</Frame>
		</Content>
	);
}
