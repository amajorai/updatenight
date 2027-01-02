import { Img } from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import {
	Block,
	type BlockProps,
	IfDrawn,
	LinkedPicture,
	TABLE,
} from "../../components/box.tsx";
import { Content } from "../../components/layout.tsx";
import { size } from "../../theme.ts";
import { COLOR, FONT } from "./theme.ts";
import type { DigestBanner } from "./types.ts";

// The small pieces every part of an issue shares. The frame of the issue
// (logo, footer, dark mode, phone rules) is the shared BaseLayout.

/** The room between the side spaces of a mail at its full width. */
export const COLUMN_WIDTH = size.width - 2 * size.gutter;

const PICTURE_FRAME = 6;

export const label: CSSProperties = {
	color: COLOR.muted,
	fontFamily: FONT.sans,
	fontSize: "13px",
	fontWeight: 500,
	lineHeight: "18px",
	margin: 0,
};

/** The soft box of the site, for a picture or a few words. */
export function Frame({
	className,
	padding,
	radius,
	...block
}: Pick<BlockProps, "above" | "children" | "className"> & {
	padding: string;
	radius: number;
}) {
	return (
		<Block
			{...block}
			className={className ? `un-frame ${className}` : "un-frame"}
			style={{ backgroundColor: COLOR.frame, borderRadius: radius, padding }}
		/>
	);
}

/** A small button, with a quiet line beside it when there is one. */
export function ButtonRow({
	above,
	button,
	note,
}: {
	above: number;
	button: ReactNode;
	note?: ReactNode;
}) {
	return (
		<Block above={above}>
			<table {...TABLE}>
				<tbody>
					<tr>
						<td>{button}</td>
						{note ? <td style={{ paddingLeft: "14px" }}>{note}</td> : null}
					</tr>
				</tbody>
			</table>
		</Block>
	);
}

/**
 * The picture of the issue on top of the mail. It links nowhere, since the
 * title and the stories under it do. Width and height are attributes, so a
 * mail app keeps the room before it loads, and while pictures are blocked the
 * alt text stands there in the letters of the mail.
 */
export function IssuePicture({ banner }: { banner: DigestBanner }) {
	return (
		<Content top={28}>
			<IfDrawn src={banner.src}>
				<Img
					alt={banner.alt}
					className="un-ink"
					height={Math.round((COLUMN_WIDTH * banner.height) / banner.width)}
					src={banner.src}
					style={{
						borderRadius: "22px",
						color: COLOR.ink,
						display: "block",
						fontFamily: FONT.sans,
						fontSize: "15px",
						height: "auto",
						lineHeight: "22px",
						width: "100%",
					}}
					width={COLUMN_WIDTH}
				/>
			</IfDrawn>
		</Content>
	);
}

/** A big picture in the soft frame of the site. Its height follows its width. */
export function Framed({
	above,
	href,
	label: name,
	src,
}: {
	above: number;
	href: string;
	/** The name of the link: the picture itself says nothing. */
	label: string;
	src: string;
}) {
	return (
		<Block above={above}>
			<IfDrawn src={src}>
				<Frame padding={`${PICTURE_FRAME}px`} radius={22}>
					<LinkedPicture
						href={href}
						label={name}
						radius={16}
						src={src}
						width={COLUMN_WIDTH - 2 * PICTURE_FRAME}
					/>
				</Frame>
			</IfDrawn>
		</Block>
	);
}
