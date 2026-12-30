import { Img, Link } from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import { size } from "../../theme.ts";
import { COLOR, FONT } from "./theme.ts";

// The small pieces every part of an issue shares. The frame of the issue
// (logo, footer, dark mode, phone rules) is the shared BaseLayout.

export const label: CSSProperties = {
	color: COLOR.muted,
	fontFamily: FONT.sans,
	fontSize: "13px",
	fontWeight: 500,
	lineHeight: "18px",
	margin: 0,
};

export const pill: CSSProperties = {
	backgroundColor: COLOR.ink,
	borderRadius: "999px",
	color: COLOR.page,
	display: "inline-block",
	fontFamily: FONT.sans,
	fontSize: "15px",
	fontWeight: 600,
	lineHeight: "20px",
	padding: "12px 22px",
};

/** One table cell that fills the row: the only box mail apps lay out alike. */
export function Block({
	children,
	className,
	style,
}: {
	children: ReactNode;
	className?: string;
	style?: CSSProperties;
}) {
	return (
		<table
			border={0}
			cellPadding={0}
			cellSpacing={0}
			role="presentation"
			style={{ borderCollapse: "separate" }}
			width="100%"
		>
			<tbody>
				<tr>
					<td className={className} style={style}>
						{children}
					</td>
				</tr>
			</tbody>
		</table>
	);
}

/** A band of the page with the side space of every mail. */
export function Band({
	children,
	top = 0,
}: {
	children: ReactNode;
	top?: number;
}) {
	return (
		<Block
			className="un-pad"
			style={{ padding: `${top}px ${size.gutter}px 0` }}
		>
			{children}
		</Block>
	);
}

/** A big picture in the soft frame of the site. Its height follows its width. */
export function Framed({
	href,
	label,
	src,
}: {
	href: string;
	/** The name of the link: the picture itself says nothing. */
	label: string;
	src: string;
}) {
	return (
		<Block
			className="un-frame"
			style={{
				backgroundColor: COLOR.frame,
				borderRadius: "22px",
				padding: "6px",
			}}
		>
			<Link aria-label={label} href={href}>
				<Img
					alt=""
					src={src}
					style={{
						borderRadius: "16px",
						display: "block",
						height: "auto",
						width: "100%",
					}}
					width="100%"
				/>
			</Link>
		</Block>
	);
}
