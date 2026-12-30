"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import type { CSSProperties } from "react";
import {
	CAPTION_LABELS,
	CAPTION_LIMITS,
	CAPTION_NETWORKS,
	type CaptionNetwork,
	captionIntentUrl,
	captionLength,
} from "@/src/lib/share/captions";
import { useCopy } from "./copy-link";
import { NETWORK_HUES, NetworkIcon } from "./network-icons";

/** One network pill: neutral, the chosen one in its network's own hue. */
function NetworkPill({ network }: { network: CaptionNetwork }) {
	const hue = network === "plain" ? null : NETWORK_HUES[network];
	return (
		<TabsPrimitive.Tab
			className="un-studio-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 font-medium text-[13.5px] outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
			style={
				{ "--c": hue === null ? 0 : 0.06, "--h": hue ?? 0 } as CSSProperties
			}
			value={network}
		>
			{network !== "plain" && (
				<NetworkIcon className="size-3.5" network={network} />
			)}
			{CAPTION_LABELS[network]}
		</TabsPrimitive.Tab>
	);
}

/**
 * The caption half of Share Studio: a pill per network, the caption for the
 * chosen one (editable, counted the way that network counts), Copy, and
 * Post where the network takes a prefilled post.
 */
export function StudioCaption({
	network,
	onChange,
	onNetworkChange,
	onShared,
	text,
	url,
}: {
	network: CaptionNetwork;
	onChange: (text: string) => void;
	onNetworkChange: (network: CaptionNetwork) => void;
	/** Called on Copy and on Post, with the network the caption was for. */
	onShared?: (network: CaptionNetwork) => void;
	text: string;
	/** The page with this network's tracking, for LinkedIn's share link. */
	url: string;
}) {
	const { copied, copy } = useCopy(text, () => onShared?.(network));
	const limit = CAPTION_LIMITS[network];
	const length = captionLength(network, text);
	const over = limit !== null && length > limit;
	const intent = captionIntentUrl(network, text, url);
	const label = CAPTION_LABELS[network];

	return (
		<div className="flex min-w-0 flex-col gap-3">
			<TabsPrimitive.Root
				onValueChange={(value) => onNetworkChange(value as CaptionNetwork)}
				value={network}
			>
				<TabsPrimitive.List
					aria-label="Caption for"
					className="-mx-5 flex gap-1.5 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
				>
					{CAPTION_NETWORKS.map((item) => (
						<NetworkPill key={item} network={item} />
					))}
				</TabsPrimitive.List>
			</TabsPrimitive.Root>

			<div className="relative">
				<textarea
					aria-invalid={over || undefined}
					aria-label={`Caption for ${label}`}
					className="field-sizing-content block min-h-[calc(4lh+2.75rem)] w-full resize-none rounded-2xl bg-input/50 px-3.5 pt-3 pb-8 text-[14px] text-foreground leading-relaxed outline-none transition-[box-shadow] focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:ring-3 aria-invalid:ring-destructive/20"
					onChange={(event) => onChange(event.target.value)}
					rows={4}
					value={text}
				/>
				{limit !== null && (
					<span
						aria-live="polite"
						className={cn(
							"pointer-events-none absolute right-3.5 bottom-2.5 text-[12px] tabular-nums",
							over ? "font-medium text-destructive" : "text-foreground/60"
						)}
					>
						{length} / {limit}
						{over && <span className="sr-only">, too long for {label}</span>}
					</span>
				)}
			</div>

			<div className="flex flex-wrap items-center gap-2">
				<Button onClick={copy} size="sm" type="button" variant="secondary">
					{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
					{copied ? "Copied" : "Copy caption"}
				</Button>
				{intent && !over && (
					<a
						className={buttonVariants({ size: "sm", variant: "secondary" })}
						href={intent}
						onClick={async () => {
							// A copy that works counts the share itself.
							if (network !== "linkedin" || !(await copy())) {
								onShared?.(network);
							}
						}}
						rel="noopener noreferrer"
						target="_blank"
					>
						{network === "linkedin" ? "Open LinkedIn" : `Post on ${label}`}
						<ArrowUpRight aria-hidden="true" />
					</a>
				)}
				{intent && over && (
					<Button disabled size="sm" type="button" variant="secondary">
						{network === "linkedin" ? "Open LinkedIn" : `Post on ${label}`}
						<ArrowUpRight aria-hidden="true" />
					</Button>
				)}
			</div>
		</div>
	);
}
