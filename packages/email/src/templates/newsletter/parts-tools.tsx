import { Img, Link, Text } from "@react-email/components";
import { Card } from "../../components/cards.tsx";
import { size } from "../../theme.ts";
import { Band, Block, label } from "./parts-base.tsx";
import { COLOR, FONT } from "./theme.ts";
import type { DigestTool } from "./types.ts";

// Tools of an issue: picture cards two to a row that fall into one column
// on a phone, or short rows in a soft block.

const GAP = 12;
/** Two cards and the gap fill the column of a 600px mail. */
const CARD_MAX = (size.width - 2 * size.gutter - GAP) / 2;

function toolLabel(tool: DigestTool): string {
	return tool.note ? `${tool.kindLabel}  ·  ${tool.note}` : tool.kindLabel;
}

/**
 * One picture card. It is an inline block with a max width, so two sit side
 * by side in a 600px mail and one fills the row on a phone, also in mail
 * apps that read no <style>.
 */
function ToolCard({ left, tool }: { left: boolean; tool: DigestTool }) {
	return (
		<div
			className="un-col"
			style={{
				display: "inline-block",
				marginRight: left ? `${GAP}px` : 0,
				marginTop: `${GAP}px`,
				maxWidth: `${CARD_MAX}px`,
				verticalAlign: "top",
				width: "100%",
			}}
		>
			<Block
				className="un-frame"
				style={{
					backgroundColor: COLOR.frame,
					borderRadius: "20px",
					padding: "6px",
				}}
			>
				{tool.image ? (
					<Link aria-label={tool.name} href={tool.url}>
						<Img
							alt=""
							src={tool.image}
							style={{
								borderRadius: "14px",
								display: "block",
								height: "auto",
								width: "100%",
							}}
							width="100%"
						/>
					</Link>
				) : null}
				<div style={{ padding: "12px 10px 10px" }}>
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
				</div>
			</Block>
		</div>
	);
}

/** Tools as picture cards, two to a row, one to a row on a phone. */
export function ToolGrid({ tools }: { tools: DigestTool[] }) {
	return (
		<Band top={4}>
			<div style={{ fontSize: 0, lineHeight: 0 }}>
				{tools.map((tool, index) => (
					<ToolCard key={tool.url} left={index % 2 === 0} tool={tool} />
				))}
			</div>
		</Band>
	);
}

/** Tools as short rows in one soft block: the daily list and the trending one. */
export function ToolLines({ tools }: { tools: DigestTool[] }) {
	return (
		<Band top={16}>
			<Block
				className="un-frame un-block"
				style={{
					backgroundColor: COLOR.frame,
					borderRadius: "20px",
					padding: "20px 22px 22px",
				}}
			>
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
			</Block>
		</Band>
	);
}
