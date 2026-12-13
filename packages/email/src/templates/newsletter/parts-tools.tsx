import { Img, Link, Text } from "@react-email/components";
import { Band, Block, label, SPACER } from "./parts-base.tsx";
import { COLOR, FONT } from "./theme.ts";
import type { DigestTool } from "./types.ts";

// Tools of an issue: picture cards two to a row, or short lines in a block.

const CARDS_PER_ROW = 2;

function ToolCard({ tool }: { tool: DigestTool }) {
	return (
		<td
			className="un-frame un-card"
			style={{
				backgroundColor: COLOR.frame,
				borderRadius: "24px",
				padding: "8px",
				verticalAlign: "top",
			}}
		>
			{tool.image ? (
				<Link href={tool.url}>
					<Img
						alt=""
						src={tool.image}
						style={{
							borderRadius: "16px",
							display: "block",
							height: "150px",
							objectFit: "cover",
							width: "100%",
						}}
						width="100%"
					/>
				</Link>
			) : null}
			<div style={{ padding: "14px 10px 12px" }}>
				<Text className="un-faint" style={{ ...label, color: COLOR.faint }}>
					{tool.note ? `${tool.kindLabel}  ·  ${tool.note}` : tool.kindLabel}
				</Text>
				<Link href={tool.url}>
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
						{tool.name}
					</Text>
				</Link>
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
		</td>
	);
}

function pairs(tools: DigestTool[]): DigestTool[][] {
	const rows: DigestTool[][] = [];
	for (let start = 0; start < tools.length; start += CARDS_PER_ROW) {
		rows.push(tools.slice(start, start + CARDS_PER_ROW));
	}
	return rows;
}

/** Tools as picture cards, two to a row, one to a row on a phone. */
export function ToolGrid({ tools }: { tools: DigestTool[] }) {
	return (
		<Band top={8}>
			{pairs(tools).map((row) => (
				<table
					border={0}
					cellPadding={0}
					cellSpacing={0}
					className="un-cards"
					key={row[0]?.url}
					role="presentation"
					style={{
						borderCollapse: "separate",
						marginTop: "12px",
						tableLayout: "fixed",
					}}
					width="100%"
				>
					<tbody>
						<tr>
							{row[0] ? <ToolCard tool={row[0]} /> : null}
							<td className="un-gap" style={{ width: "12px" }} />
							{row[1] ? <ToolCard tool={row[1]} /> : <td className="un-gap" />}
						</tr>
					</tbody>
				</table>
			))}
		</Band>
	);
}

function ToolLine({ tool }: { tool: DigestTool }) {
	return (
		<table
			border={0}
			cellPadding={0}
			cellSpacing={0}
			role="presentation"
			style={{ marginTop: "8px" }}
			width="100%"
		>
			<tbody>
				<tr>
					{tool.image ? (
						<td style={{ verticalAlign: "top", width: "92px" }}>
							<Link href={tool.url}>
								<Img
									alt=""
									height={58}
									src={tool.image}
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
					<td style={{ verticalAlign: "top" }}>
						<Link href={tool.url}>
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
								{tool.name}
								<span
									className="un-faint"
									style={{
										color: COLOR.faint,
										fontSize: "13px",
										fontWeight: 500,
									}}
								>
									{`${SPACER}${tool.note ?? tool.kindLabel}`}
								</span>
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
							{tool.tagline}
						</Text>
					</td>
				</tr>
			</tbody>
		</table>
	);
}

/** Tools as short lines in one soft block: the daily list and the trending one. */
export function ToolLines({ tools }: { tools: DigestTool[] }) {
	return (
		<Band top={20}>
			<Block
				className="un-frame un-block"
				style={{
					backgroundColor: COLOR.frame,
					borderRadius: "24px",
					padding: "14px 22px 24px",
				}}
			>
				{tools.map((tool) => (
					<div key={tool.url} style={{ paddingTop: "10px" }}>
						<ToolLine tool={tool} />
					</div>
				))}
			</Block>
		</Band>
	);
}
