import { Hr, Img, Link } from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import { light } from "../theme.ts";
import {
	MSO_TABLE_CLOSE,
	Mso,
	MsoSpace,
	msoTableOpen,
	NotMso,
} from "./mso.tsx";

// The boxes every mail is built from. A box is one table cell, since a cell
// is the only box whose padding, border and colour Word draws too.

/** The attributes of every layout table. */
export const TABLE = {
	border: 0,
	cellPadding: 0,
	cellSpacing: 0,
	role: "presentation",
} as const;

/** The colour of a cell as an attribute, next to its style. */
export function cellColor(color: CSSProperties["backgroundColor"]) {
	return color ? { bgcolor: color } : {};
}

export interface BlockProps {
	/** Room over the box, in px. */
	above?: number;
	/** Room under the box, in px. */
	below?: number;
	children: ReactNode;
	className?: string;
	/** Keeps the box as wide as its row when a long address is in it. */
	fixed?: boolean;
	style?: CSSProperties;
}

/** One table cell that fills the row: the only box mail apps lay out alike. */
export function Block({
	above = 0,
	below = 0,
	children,
	className,
	fixed = false,
	style,
}: BlockProps) {
	return (
		<>
			<MsoSpace px={above} side="above" />
			<table
				{...TABLE}
				style={{
					borderCollapse: "separate",
					...(above > 0 ? { marginTop: above } : {}),
					...(below > 0 ? { marginBottom: below } : {}),
					...(fixed ? { tableLayout: "fixed" } : {}),
				}}
				width="100%"
			>
				<tbody>
					<tr>
						<td
							{...cellColor(style?.backgroundColor)}
							className={className}
							style={style}
						>
							{children}
						</td>
					</tr>
				</tbody>
			</table>
			<MsoSpace px={below} side="below" />
		</>
	);
}

/** A soft box with a thin border: a link written out, or a quote. */
export function SoftBox({
	className,
	padding,
	radius,
	...block
}: Omit<BlockProps, "fixed" | "style"> & { padding: string; radius: number }) {
	return (
		<Block
			{...block}
			className={className ? `un-box ${className}` : "un-box"}
			fixed
			style={{
				backgroundColor: light.surface,
				border: `1px solid ${light.border}`,
				borderRadius: radius,
				padding,
			}}
		/>
	);
}

const MSO_LINE = `${msoTableOpen(
	"100%",
	` style="border-top:1px solid ${light.border};font-size:1px;mso-line-height-rule:exactly;line-height:1px"`
)}&nbsp;${MSO_TABLE_CLOSE}`;

/** A thin line. Word draws its own grey bar for an <hr>, so it gets a cell. */
export function Line({ above, below }: { above: number; below: number }) {
	return (
		<>
			<MsoSpace px={above} side="above" />
			<Mso html={MSO_LINE} />
			<MsoSpace px={below} side="below" />
			<NotMso>
				<Hr
					className="un-rule"
					style={{
						borderColor: light.border,
						margin: `${above}px 0 ${below}px`,
					}}
				/>
			</NotMso>
		</>
	);
}

/** The kinds of picture Word cannot draw. It shows a red cross for them. */
const NOT_FOR_WORD = /\.(?:svg|webp|avif)(?:[?#]|$)/i;

/** What a picture is in. Word leaves it out when it cannot draw the picture. */
export function IfDrawn({
	children,
	src,
}: {
	children: ReactNode;
	src: string;
}) {
	return NOT_FOR_WORD.test(src) ? <NotMso>{children}</NotMso> : children;
}

/**
 * A picture that links to a page and fills its box. `width` is the px it has
 * in a 600px mail, as an attribute, because Word reads no other width.
 */
export function LinkedPicture({
	alt = "",
	href,
	label,
	radius,
	src,
	width,
}: {
	alt?: string;
	href: string;
	/** The name of the link when the picture itself says nothing. */
	label?: string;
	radius: number;
	src: string;
	width: number;
}) {
	return (
		<Link aria-label={label} href={href}>
			<Img
				alt={alt}
				src={src}
				style={{
					borderRadius: radius,
					display: "block",
					height: "auto",
					width: "100%",
				}}
				width={width}
			/>
		</Link>
	);
}
