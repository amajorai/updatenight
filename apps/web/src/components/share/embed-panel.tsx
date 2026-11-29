"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { embedIframeHtml } from "@/src/lib/share/embed";
import type { BadgeTheme } from "./badge-svg";
import { EmbedCard } from "./embed-card";
import type { EmbedEntry } from "./types";

/**
 * "Embed this": the card as it shows on another site, light or dark, and the
 * iframe code to paste. Sits next to the badge panel.
 */
export function EmbedPanel({
	entry,
	frameUrl,
	className,
}: {
	className?: string;
	entry: EmbedEntry;
	/** The embed address for a theme, such as `/embed/tool/fernwright?theme=dark`. */
	frameUrl: (theme: BadgeTheme) => string;
}) {
	const [theme, setTheme] = useState<BadgeTheme>("light");
	const [copied, setCopied] = useState(false);
	const snippet = embedIframeHtml(frameUrl(theme), entry.name);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(snippet);
		} catch {
			// The snippet stays on screen to select by hand.
		}
		setCopied(true);
		setTimeout(() => setCopied(false), 1800);
	};

	return (
		<section
			className={cn(
				"self-start overflow-hidden rounded-[24px] border border-border/70 bg-card",
				className
			)}
		>
			<div
				className="un-badge-stage relative grid min-h-[168px] place-items-center px-4 py-10"
				data-theme={theme}
			>
				<span
					className={cn(
						"absolute top-3 left-4 font-medium text-[10.5px] uppercase tracking-[0.12em]",
						theme === "dark" ? "text-white/40" : "text-black/40"
					)}
				>
					On your site
				</span>
				<EmbedCard
					className="un-badge-drop"
					entry={entry}
					key={theme}
					theme={theme}
				/>
			</div>

			<div className="flex flex-col gap-4 p-4 sm:p-5">
				<div>
					<h3 className="font-semibold text-[16px] text-foreground tracking-tight">
						Embed a card
					</h3>
					<p className="mt-0.5 text-[13.5px] text-foreground/60 leading-snug">
						A small card for blog posts and docs. It opens {entry.name} on
						Update Night in a new tab.
					</p>
				</div>

				<fieldset className="inline-flex self-start rounded-full border-0 bg-foreground/[0.06] p-0.5">
					<legend className="sr-only">Card colour</legend>
					{(["light", "dark"] as const).map((value) => (
						<button
							aria-pressed={theme === value}
							className={cn(
								"h-8 rounded-full px-3.5 font-medium text-[13px] transition-colors",
								theme === value
									? "bg-background text-foreground shadow-sm"
									: "text-foreground/55 hover:text-foreground"
							)}
							key={value}
							onClick={() => setTheme(value)}
							type="button"
						>
							{value === "light" ? "Light" : "Dark"}
						</button>
					))}
				</fieldset>

				<div className="rounded-2xl bg-foreground/[0.04]">
					<div className="flex items-center gap-1 px-2 pt-2">
						<span className="h-7 rounded-full bg-foreground px-3 font-medium text-[12.5px] text-background leading-7">
							HTML
						</span>
						<button
							className={cn(
								"ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-medium text-[13px] transition-colors",
								copied
									? "bg-foreground text-background"
									: "bg-background text-foreground shadow-sm hover:bg-background/80"
							)}
							onClick={copy}
							type="button"
						>
							{copied ? (
								<Check className="size-4" />
							) : (
								<Copy className="size-4" />
							)}
							{copied ? "Copied" : "Copy"}
						</button>
					</div>
					<p className="select-all break-all px-3.5 pt-2.5 pb-3.5 text-[12.5px] text-foreground/75 leading-relaxed">
						{snippet}
					</p>
				</div>
			</div>
		</section>
	);
}
