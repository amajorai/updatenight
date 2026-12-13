import {
	Body,
	Container,
	Head,
	Html,
	Img,
	Link,
	Preview,
} from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import { COLOR, FONT, FONT_SHEET, NEWSLETTER_CSS, WIDTH } from "./theme.ts";

// The frame of every issue and the small pieces each part shares.

// Spaces that a mail app keeps: plain ones fold into one.
export const SPACER = String.fromCharCode(160).repeat(3);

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
	fontWeight: 500,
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

/** The page of every issue: fonts, the dark colours and the centred column. */
export function Shell({
	children,
	preview,
}: {
	children: ReactNode;
	preview: string;
}) {
	return (
		<Html lang="en">
			<Head>
				<meta content="light dark" name="color-scheme" />
				<meta content="light dark" name="supported-color-schemes" />
				<link href={FONT_SHEET} rel="stylesheet" />
				<style>{NEWSLETTER_CSS}</style>
			</Head>
			<Preview>{preview}</Preview>
			<Body
				className="un-page"
				style={{
					backgroundColor: COLOR.page,
					fontFamily: FONT.sans,
					margin: 0,
					padding: 0,
				}}
			>
				<Container
					style={{ margin: "0 auto", maxWidth: `${WIDTH}px`, width: "100%" }}
				>
					{children}
				</Container>
			</Body>
		</Html>
	);
}

/** A band of the page with the side margins of the issue. */
export function Band({
	children,
	top = 0,
}: {
	children: ReactNode;
	top?: number;
}) {
	return (
		<Block className="un-pad" style={{ padding: `${top}px 24px 0` }}>
			{children}
		</Block>
	);
}

/** A picture in the soft frame of the site. */
export function Framed({
	alt,
	height,
	href,
	src,
}: {
	alt: string;
	height?: number;
	href: string;
	src: string;
}) {
	return (
		<Block
			className="un-frame"
			style={{
				backgroundColor: COLOR.frame,
				borderRadius: "26px",
				padding: "8px",
			}}
		>
			<Link href={href}>
				<Img
					alt={alt}
					src={src}
					style={{
						borderRadius: "18px",
						display: "block",
						height: height ? `${height}px` : "auto",
						objectFit: "cover",
						width: "100%",
					}}
					width="100%"
				/>
			</Link>
		</Block>
	);
}
