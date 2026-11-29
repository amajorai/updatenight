import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import type { CSSProperties } from "react";
import type { EmbedEntry } from "./types";
import { UpdateNightMark } from "./un-mark";

/** Same rule as the directory monograms: one hue per name. */
export function hueForName(name: string) {
	const hues = [72, 351.9, 320.6, 276, 202.9, 152.9, 122.8];
	let h = 0;
	for (const c of name) {
		// Same as `>>> 0`: keep the hash an unsigned 32-bit number.
		h = (h * 31 + c.charCodeAt(0)) % 4_294_967_296;
	}
	return hues[h % hues.length];
}

/**
 * The card inside `/embed/[kind]/[slug]`, shown in an iframe on other sites.
 * A small ticket: the entry on top, the stub below links back to Update Night.
 * It renders with no client script. The whole card is one link that opens in
 * a new tab (`target="_blank"`), since it sits inside someone else's page.
 *
 * Size the iframe 400 x 168 (it shrinks to 280 wide). The route sets
 * `theme` from `?theme=dark`; the body background must be transparent.
 */
export function EmbedCard({
	entry,
	theme = "light",
	className,
}: {
	entry: EmbedEntry;
	theme?: "light" | "dark";
	className?: string;
}) {
	const dark = theme === "dark";
	const hue = hueForName(entry.name);
	return (
		<a
			className={cn(
				"un-embed group flex h-[168px] w-full max-w-[400px] flex-col overflow-hidden rounded-[18px] no-underline outline-none",
				dark
					? "bg-[oklch(0.2_0.02_270)] text-white"
					: "bg-white text-[oklch(0.2_0.02_270)]",
				dark
					? "ring-1 ring-white/10 ring-inset"
					: "ring-1 ring-black/10 ring-inset",
				className
			)}
			href={entry.href}
			rel="noopener"
			style={{ fontFamily: "var(--font-geist-sans), system-ui, sans-serif" }}
			target="_blank"
		>
			<div className="flex min-h-0 flex-1 items-start gap-3.5 px-4 pt-4">
				{entry.logo ? (
					// biome-ignore lint/performance/noImgElement: the embed page ships without next/image
					<img
						alt=""
						className="size-14 shrink-0 rounded-[14px] object-cover"
						height={56}
						src={entry.logo}
						width={56}
					/>
				) : (
					<span
						aria-hidden="true"
						className="grid size-14 shrink-0 place-items-center rounded-[14px] font-bold text-[24px]"
						style={
							{
								background: dark
									? `oklch(0.34 0.08 ${hue})`
									: `oklch(0.94 0.05 ${hue})`,
								color: dark
									? `oklch(0.9 0.12 ${hue})`
									: `oklch(0.42 0.14 ${hue})`,
								fontFamily:
									"var(--font-display), var(--font-geist-sans), sans-serif",
							} as CSSProperties
						}
					>
						{entry.name.trim().charAt(0).toUpperCase()}
					</span>
				)}
				<div className="min-w-0 flex-1">
					<p
						className={cn(
							"font-medium text-[10.5px] uppercase tracking-[0.12em]",
							dark ? "text-white/45" : "text-black/45"
						)}
					>
						{entry.kindLabel}
					</p>
					<p className="truncate font-semibold text-[17px] leading-tight tracking-tight">
						{entry.name}
					</p>
					{entry.tagline && (
						<p
							className={cn(
								"mt-1 line-clamp-2 text-[13px] leading-snug",
								dark ? "text-white/65" : "text-black/60"
							)}
						>
							{entry.tagline}
						</p>
					)}
				</div>
			</div>

			<div
				className={cn(
					"flex h-10 shrink-0 items-center gap-2 border-t border-dashed px-4 text-[12.5px]",
					dark
						? "border-white/15 text-white/70"
						: "border-black/15 text-black/60"
				)}
			>
				<span
					className={cn(
						"grid size-5 place-items-center rounded-[6px]",
						dark
							? "bg-white text-[oklch(0.2_0.02_270)]"
							: "bg-[oklch(0.2_0.04_270)] text-white"
					)}
				>
					<UpdateNightMark className="h-3 w-3" />
				</span>
				<span>
					Found on{" "}
					<span
						className={cn("font-semibold", dark ? "text-white" : "text-black")}
					>
						Update Night
					</span>
				</span>
				<span
					className={cn(
						"ml-auto inline-flex items-center gap-0.5 font-medium transition-transform group-hover:translate-x-0.5",
						dark ? "text-white" : "text-black"
					)}
				>
					View
					<ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5" />
				</span>
			</div>
		</a>
	);
}

/**
 * The "Embed this" panel for entry pages: the iframe snippet and a preview.
 * Kept small; it sits under the badge panel.
 */
export function embedSnippet(embedUrl: string, name: string) {
	const esc = (s: string) =>
		s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
	return `<iframe src="${esc(embedUrl)}" title="${esc(name)} on Update Night" width="400" height="168" style="border:0;max-width:100%" loading="lazy"></iframe>`;
}
