import { Link } from "@react-email/components";
import type { ReactNode } from "react";
import { SANS } from "../theme.ts";
import { cellColor, TABLE } from "./box.tsx";
import type { MailStyle } from "./mso.tsx";

/** "main": the one action of a mail. "small": a button with words beside it. */
const KINDS = {
	main: { fontSize: "16px", padding: "14px 28px" },
	small: { fontSize: "15px", padding: "12px 22px" },
} as const;

/**
 * A link that looks like a pill. Word reads no padding on a link, so the
 * cell around it has the same colour and the room in `mso-padding-alt`: a
 * box with square corners there, and the same pill everywhere else. On a
 * phone the main button fills the row.
 */
export function PillButton({
	background,
	children,
	color,
	href,
	kind,
	tone,
}: {
	background: string;
	children: ReactNode;
	color: string;
	href: string;
	kind: keyof typeof KINDS;
	/** The class that changes the colours in dark mode. */
	tone?: string;
}) {
	const { fontSize, padding } = KINDS[kind];
	const pill = { backgroundColor: background, borderRadius: "999px" };
	const cellStyle: MailStyle = { ...pill, msoPaddingAlt: padding };
	const linkStyle: MailStyle = {
		...pill,
		color,
		display: "inline-block",
		fontFamily: SANS,
		fontSize,
		fontWeight: 600,
		lineHeight: "20px",
		msoPaddingAlt: "0px",
		padding,
		textDecoration: "none",
	};
	return (
		<table
			{...TABLE}
			className={kind === "main" ? "un-button-row" : undefined}
			style={{ borderCollapse: "separate" }}
		>
			<tbody>
				<tr>
					<td
						{...cellColor(background)}
						align="center"
						className={tone}
						style={cellStyle}
					>
						<Link
							className={kind === "main" ? "un-button" : tone}
							href={href}
							style={linkStyle}
						>
							{children}
						</Link>
					</td>
				</tr>
			</tbody>
		</table>
	);
}
