import { SITE_URL } from "@/src/lib/site";
import { LOGO_DATA_URI } from "./logo";

// Presentational template rendered to an OG image by takumi (see ./route.tsx).
// Keep styles inline and flex-based: takumi requires explicit display values
// and does not read the app stylesheet. Geist is embedded in @takumi-rs/core,
// so it matches the site font without loading anything.

const KIND_LABELS: Record<string, string> = {
	tool: "Tool",
	skill: "Agent Skill",
	mcp: "MCP Server",
	"component-library": "Component library",
	component: "Component",
};

const SITE_NAME = "Update Night";
const SITE_HOST = new URL(SITE_URL).host;

export function OgTemplate({
	title,
	subtitle,
	kind,
}: {
	title: string;
	subtitle?: string;
	kind?: string;
}) {
	const badge = kind ? KIND_LABELS[kind] : undefined;

	return (
		<div
			style={{
				width: "100%",
				height: "100%",
				display: "flex",
				flexDirection: "column",
				justifyContent: "space-between",
				padding: "72px",
				background: "#0a0a0a",
				color: "#fafafa",
				fontFamily: "Geist",
			}}
		>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
					{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
					<img
						alt={SITE_NAME}
						height={36}
						src={LOGO_DATA_URI}
						style={{ height: "36px", width: "auto" }}
						width={36}
					/>
					<span style={{ fontSize: "28px", fontWeight: 600 }}>{SITE_NAME}</span>
				</div>
				{badge ? (
					<span
						style={{
							display: "flex",
							alignItems: "center",
							padding: "10px 22px",
							borderRadius: "9999px",
							border: "1px solid rgba(250,250,250,0.18)",
							color: "#d4d4d8",
							fontSize: "22px",
							fontWeight: 500,
							letterSpacing: "0.06em",
							textTransform: "uppercase",
						}}
					>
						{badge}
					</span>
				) : null}
			</div>

			<div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
				<div
					style={{
						display: "flex",
						fontSize: "68px",
						fontWeight: 600,
						lineHeight: 1.1,
						letterSpacing: "-0.03em",
						textOverflow: "ellipsis",
						lineClamp: 2,
					}}
				>
					{title}
				</div>
				{subtitle ? (
					<div
						style={{
							display: "flex",
							fontSize: "34px",
							fontWeight: 400,
							lineHeight: 1.35,
							color: "#a1a1aa",
							textOverflow: "ellipsis",
							lineClamp: 2,
						}}
					>
						{subtitle}
					</div>
				) : null}
			</div>

			<div
				style={{
					display: "flex",
					fontSize: "24px",
					fontWeight: 500,
					color: "#71717a",
				}}
			>
				{SITE_HOST}
			</div>
		</div>
	);
}
