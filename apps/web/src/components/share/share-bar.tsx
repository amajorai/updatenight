"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, Ellipsis, Link2 } from "lucide-react";
import { useCopy } from "./copy-link";
import type { ShareNetwork } from "./network-icons";
import { ShareMenu, ShareTile } from "./share-menu";
import type { ShareLink } from "./types";

/**
 * The compact row for a news story or a detail page header: copy, the first
 * four networks, and "more", which opens the full menu.
 */
export function ShareBar({
	url,
	title,
	text,
	links,
	onCopy,
	onShare,
	onNativeShare,
	kindLabel,
	label = "Share",
	top = 4,
	align = "end",
	className,
}: {
	url: string;
	title: string;
	text?: string;
	/** All networks, most useful first. The first `top` get a button of their own. */
	links: ShareLink[];
	onCopy?: () => void;
	onShare?: (network: ShareNetwork) => void;
	onNativeShare?: () => void;
	kindLabel?: string;
	/** The word in front of the row. Pass an empty string to drop it. */
	label?: string;
	top?: number;
	align?: "start" | "end";
	className?: string;
}) {
	const { copied, copy } = useCopy(url, onCopy);
	return (
		<div className={cn("flex items-center gap-1.5", className)}>
			{label && (
				<span className="mr-1 font-medium text-[11px] text-foreground/45 uppercase tracking-[0.1em] max-sm:sr-only">
					{label}
				</span>
			)}
			<button
				aria-label={copied ? "Link copied" : "Copy link"}
				className={cn(
					"inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 font-medium text-[13px] transition-colors",
					copied
						? "bg-foreground text-background"
						: "bg-foreground/[0.06] text-foreground hover:bg-foreground/[0.1]"
				)}
				onClick={copy}
				type="button"
			>
				{copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
				<span className="max-[380px]:sr-only">
					{copied ? "Copied" : "Copy link"}
				</span>
			</button>
			<ul className="flex items-center gap-1.5">
				{links.slice(0, top).map((link) => (
					<li key={link.network}>
						<ShareTile
							link={link}
							onShare={onShare}
							showLabel={false}
							size={36}
						/>
					</li>
				))}
			</ul>
			<ShareMenu
				align={align}
				kindLabel={kindLabel}
				links={links}
				onCopy={onCopy}
				onNativeShare={onNativeShare}
				onShare={onShare}
				text={text}
				title={title}
				trigger={
					<>
						<Ellipsis aria-hidden="true" className="size-4" />
						<span className="sr-only">More ways to share</span>
					</>
				}
				triggerClassName="size-9 justify-center border-0 bg-foreground/[0.06] px-0 hover:bg-foreground/[0.1]"
				url={url}
			/>
		</div>
	);
}
