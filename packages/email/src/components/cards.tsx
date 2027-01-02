import { Img, Link, Text } from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import { light, SANS, SERIF } from "../theme.ts";
import { IfDrawn, TABLE } from "./box.tsx";
import { MsoSpace } from "./mso.tsx";

// The shared rows of every list in a mail: the stories of a digest, the
// tools of the picks mail, the first moves of the welcome mail. One table
// per row, so Gmail, Apple Mail and Outlook lay it out alike.

export interface CardProps {
	/** The words under the title. */
	body?: string;
	/** Leaves out the line above the row, for the first row of a list. */
	first?: boolean;
	/** The page the title opens. Left out, the title is plain text. */
	href?: string;
	/** An https picture, shown small on the right. Its height follows its width. */
	image?: string;
	/** A number in the left column, for a numbered list. */
	index?: number;
	/** A small word over the title, such as the kind of an entry. */
	label?: string;
	/** A small line under the text: the source, a kind, a count. */
	meta?: string;
	title: string;
	/** "story": a serif headline. "item": a short bold name. */
	variant?: "item" | "story";
}

/** The room over a row, and between the line above it and its words. */
const ROW_SPACE = 20;
const FIRST_ROW_SPACE = 8;
const NUM_WIDTH = 40;
const THUMB_WIDTH = 122;
const THUMB_GAP = 18;

function Title({
	children,
	href,
	variant,
}: {
	children: ReactNode;
	href?: string;
	variant: "item" | "story";
}) {
	const style = variant === "story" ? styles.storyTitle : styles.itemTitle;
	return (
		<Text
			className={variant === "story" ? "un-ink un-story-title" : "un-ink"}
			style={style}
		>
			{href ? (
				<Link className="un-ink" href={href} style={styles.titleLink}>
					{children}
				</Link>
			) : (
				children
			)}
		</Text>
	);
}

/**
 * One row of a list: an optional number, the words, an optional picture. The
 * line above it is on each cell, since Word draws no border on a table.
 */
export function Card({
	body,
	first = false,
	href,
	image,
	index,
	label,
	meta,
	title,
	variant = "story",
}: CardProps) {
	const space = first ? FIRST_ROW_SPACE : ROW_SPACE;
	const cell: CSSProperties = {
		borderTop: first ? "none" : `1px solid ${light.border}`,
		paddingTop: first ? 0 : ROW_SPACE,
		verticalAlign: "top",
	};
	return (
		<>
			<MsoSpace px={space} side="above" />
			<table {...TABLE} style={{ marginTop: space }} width="100%">
				<tbody>
					<tr>
						{index === undefined ? null : (
							<td
								className="un-faint un-num un-rule"
								style={{ ...styles.num, ...cell }}
								width={NUM_WIDTH}
							>
								{index}
							</td>
						)}
						<td className="un-rule" style={cell}>
							{label ? (
								<Text className="un-faint" style={styles.label}>
									{label}
								</Text>
							) : null}
							<Title href={href} variant={variant}>
								{title}
							</Title>
							{body ? (
								<Text className="un-muted" style={styles.body}>
									{body}
								</Text>
							) : null}
							{meta ? (
								<Text className="un-faint" style={styles.meta}>
									{meta}
								</Text>
							) : null}
						</td>
						{image ? (
							<td
								className="un-thumb-cell un-rule"
								style={{ ...cell, ...styles.thumbCell }}
							>
								{href ? (
									<Link aria-label={title} href={href}>
										<Thumb src={image} />
									</Link>
								) : (
									<Thumb src={image} />
								)}
							</td>
						) : null}
					</tr>
				</tbody>
			</table>
		</>
	);
}

/** A small picture with its own height, so no client squeezes it. */
function Thumb({ src }: { src: string }) {
	return (
		<IfDrawn src={src}>
			<Img
				alt=""
				className="un-thumb"
				src={src}
				style={styles.thumb}
				width={THUMB_WIDTH}
			/>
		</IfDrawn>
	);
}

const styles = {
	num: {
		color: light.faint,
		fontFamily: SERIF,
		fontSize: "28px",
		lineHeight: "30px",
		width: `${NUM_WIDTH}px`,
	},
	label: {
		color: light.faint,
		fontFamily: SANS,
		fontSize: "13px",
		fontWeight: 500,
		lineHeight: "18px",
		margin: "0 0 4px",
	},
	storyTitle: {
		color: light.ink,
		fontFamily: SERIF,
		fontSize: "24px",
		fontWeight: 400,
		lineHeight: "28px",
		margin: 0,
	},
	itemTitle: {
		color: light.ink,
		fontFamily: SANS,
		fontSize: "16px",
		fontWeight: 600,
		letterSpacing: "-0.01em",
		lineHeight: "22px",
		margin: 0,
	},
	titleLink: {
		color: light.ink,
		textDecoration: "none",
	},
	body: {
		color: light.muted,
		fontFamily: SANS,
		fontSize: "15px",
		lineHeight: "23px",
		margin: "6px 0 0",
	},
	meta: {
		color: light.faint,
		fontFamily: SANS,
		fontSize: "13px",
		fontWeight: 500,
		lineHeight: "18px",
		margin: "8px 0 0",
	},
	thumbCell: {
		paddingLeft: THUMB_GAP,
		width: `${THUMB_WIDTH}px`,
	},
	thumb: {
		borderRadius: "12px",
		display: "block",
		height: "auto",
		maxWidth: "100%",
		width: `${THUMB_WIDTH}px`,
	},
} satisfies Record<string, CSSProperties>;
