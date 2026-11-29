"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import {
	BADGE_SIZES,
	type BadgeSize,
	type BadgeTheme,
	badgeDataUri,
} from "./badge-svg";

const escapeHtml = (s: string) =>
	s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
const escapeMarkdown = (s: string) => s.replace(/([\\[\]()])/g, "\\$1");

/**
 * The copy-paste snippets for a badge. Exported so the API route and the tests
 * use the same text as the panel. `pageUrl` must already carry
 * `?ref=badge-<slug>&utm_source=badge`.
 */
export function buildBadgeSnippets({
	name,
	pageUrl,
	badgeUrl,
	size,
}: {
	name: string;
	pageUrl: string;
	badgeUrl: string;
	size: BadgeSize;
}) {
	const { width, height } = BADGE_SIZES[size];
	const alt = `${name} on Update Night`;
	return {
		html: `<a href="${escapeHtml(pageUrl)}" target="_blank" rel="noopener"><img src="${escapeHtml(badgeUrl)}" alt="${escapeHtml(alt)}" width="${width}" height="${height}" /></a>`,
		markdown: `[![${escapeMarkdown(alt)}](${badgeUrl})](${pageUrl})`,
	};
}

function Segmented<T extends string>({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: T;
	options: { value: T; label: string }[];
	onChange: (v: T) => void;
}) {
	return (
		<fieldset className="inline-flex rounded-full border-0 bg-foreground/[0.06] p-0.5">
			<legend className="sr-only">{label}</legend>
			{options.map((o) => (
				<button
					aria-pressed={value === o.value}
					className={cn(
						"h-8 rounded-full px-3.5 font-medium text-[13px] transition-colors",
						value === o.value
							? "bg-background text-foreground shadow-sm"
							: "text-foreground/55 hover:text-foreground"
					)}
					key={o.value}
					onClick={() => onChange(o.value)}
					type="button"
				>
					{o.label}
				</button>
			))}
		</fieldset>
	);
}

/**
 * "Add a badge to your site": a live preview on a stand-in page, three
 * choices and the snippet to paste. For entry pages (owners only) and the
 * publisher dashboard.
 */
export function BadgePanel({
	name,
	pageUrl,
	badgeUrl,
	count,
	countLabel,
	className,
}: {
	/** The entry's name, used in the alt text. */
	name: string;
	/** The entry page with `?ref=badge-<slug>&utm_source=badge`. */
	pageUrl: string;
	/** Builds the public badge address, such as `/api/badge/tool/fernwright.svg?theme=dark&size=small&count=1`. */
	badgeUrl: (o: {
		theme: BadgeTheme;
		size: BadgeSize;
		count: boolean;
	}) => string;
	/** A real count (saves or upvotes). Leave out when there is none: the option then hides. */
	count?: number;
	/** The word under the count on the regular badge, such as "saves". Letters only. */
	countLabel?: string;
	className?: string;
}) {
	const [theme, setTheme] = useState<BadgeTheme>("light");
	const [size, setSize] = useState<BadgeSize>("regular");
	const [showCount, setShowCount] = useState(count !== undefined);
	const [format, setFormat] = useState<"html" | "markdown">("html");
	const [copied, setCopied] = useState(false);

	const withCount = showCount && count !== undefined;
	const src = badgeUrl({ theme, size, count: withCount });
	const snippet = buildBadgeSnippets({ name, pageUrl, badgeUrl: src, size })[
		format
	];
	const preview = badgeDataUri({
		theme,
		size,
		count: withCount ? count : undefined,
		label: countLabel,
	});
	const { width, height } = BADGE_SIZES[size];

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
				className="un-badge-stage relative grid min-h-[168px] place-items-center px-6 py-10"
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
				{/* biome-ignore lint/performance/noImgElement: a data URI preview of the exact SVG people embed */}
				<img
					alt={`${name} on Update Night`}
					className="un-badge-drop"
					height={height}
					key={preview}
					src={preview}
					width={width}
				/>
			</div>

			<div className="flex flex-col gap-4 p-4 sm:p-5">
				<div>
					<h3 className="font-semibold text-[16px] text-foreground tracking-tight">
						Add a badge to your site
					</h3>
					<p className="mt-0.5 text-[13.5px] text-foreground/60 leading-snug">
						Put it in your footer or README. It links people to {name} on Update
						Night.
					</p>
				</div>

				<div className="flex flex-wrap items-center gap-2">
					<Segmented
						label="Badge colour"
						onChange={setTheme}
						options={[
							{ value: "light", label: "Light" },
							{ value: "dark", label: "Dark" },
						]}
						value={theme}
					/>
					<Segmented
						label="Badge size"
						onChange={setSize}
						options={[
							{ value: "regular", label: "Regular" },
							{ value: "small", label: "Small" },
						]}
						value={size}
					/>
					{count !== undefined && (
						<label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-2 text-[13px] text-foreground/70">
							<input
								checked={showCount}
								className="size-4 accent-foreground"
								onChange={(e) => setShowCount(e.target.checked)}
								type="checkbox"
							/>
							Show {countLabel ?? "count"}
						</label>
					)}
				</div>

				<div className="rounded-2xl bg-foreground/[0.04]">
					<div className="flex items-center gap-1 px-2 pt-2">
						{(["html", "markdown"] as const).map((f) => (
							<button
								className={cn(
									"h-7 rounded-full px-3 font-medium text-[12.5px] transition-colors",
									format === f
										? "bg-foreground text-background"
										: "text-foreground/55 hover:text-foreground"
								)}
								key={f}
								onClick={() => setFormat(f)}
								type="button"
							>
								{f === "html" ? "HTML" : "Markdown"}
							</button>
						))}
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
