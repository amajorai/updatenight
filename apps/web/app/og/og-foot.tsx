import type { ReactNode } from "react";
import { SITE_HOST } from "@/src/lib/site";

/** The address on the left, facts about the page on the right. */
export function FootRow({ children }: { children?: ReactNode }) {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
			}}
		>
			<span
				style={{
					display: "flex",
					fontSize: 22,
					fontWeight: 500,
					color: "rgba(255,255,255,0.55)",
				}}
			>
				{SITE_HOST}
			</span>
			<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
				{children}
			</div>
		</div>
	);
}
