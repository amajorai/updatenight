"use client";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Check, Link2, Share2 } from "lucide-react";
import { useState } from "react";
import { type ShareTarget, shareLinks } from "@/src/lib/deals";

const NETWORKS: { label: string; target: ShareTarget }[] = [
	{ label: "Share on X", target: "x" },
	{ label: "Share on LinkedIn", target: "linkedin" },
	{ label: "Share on WhatsApp", target: "whatsapp" },
	{ label: "Share on Telegram", target: "telegram" },
];

/**
 * Share menu for the page or one deal: copy the link, or open the share
 * page of X, LinkedIn, WhatsApp or Telegram in a new tab.
 */
export function DealShare({
	label,
	text,
	url,
	variant = "icon",
}: {
	/** Accessible name, for example "Share the Black Friday deal of Acme". */
	label: string;
	text: string;
	/** Absolute URL to share. */
	url: string;
	variant?: "icon" | "button";
}) {
	const [copied, setCopied] = useState(false);
	const links = shareLinks(url, text);

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(url);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			window.prompt("Copy this link", url);
		}
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label={label}
				className={
					variant === "icon"
						? "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-foreground/10"
						: "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-4xl border border-border bg-background px-3 font-medium text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted dark:bg-transparent"
				}
			>
				<Share2 aria-hidden="true" className="size-4" />
				{variant === "button" && <span>Share</span>}
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-52">
				<DropdownMenuItem closeOnClick={false} onClick={copyLink}>
					{copied ? (
						<Check aria-hidden="true" />
					) : (
						<Link2 aria-hidden="true" />
					)}
					{copied ? "Link copied" : "Copy link"}
				</DropdownMenuItem>
				{NETWORKS.map((network) => (
					<DropdownMenuItem
						key={network.target}
						onClick={() =>
							window.open(
								links[network.target],
								"_blank",
								"noopener,noreferrer"
							)
						}
					>
						{network.label}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
