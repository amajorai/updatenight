"use client";

import { sharedStackPath } from "@updatenight/types/stack";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, Link2, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
	PANEL_ACTION_SOLID,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { useCopy } from "@/src/components/share/copy-link";
import { ShareTile } from "@/src/components/share/share-menu";
import { useShareRef } from "@/src/lib/referral/use-share-ref";
import { buildDirectShareUrl, buildShareLinks } from "@/src/lib/share/links";

const SCHEME = /^https?:\/\/(www\.)?/;
// The networks with a tile of their own; the phone's share sheet has the rest.
const NETWORK_TILES = 5;

/** The address "Copy link" copies for a shared stack. */
export function useStackLink(id: string): string {
	const ref = useShareRef();
	return useMemo(
		() =>
			buildDirectShareUrl(
				{ campaign: "stack", path: sharedStackPath(id), ref },
				"copy"
			),
		[id, ref]
	);
}

/**
 * The link of a shared stack, ready to pass on: the address with "Copy
 * link", the first networks, and the phone's own share sheet where there is
 * one. It sits inside a dialog, so it is laid out flat instead of opening the
 * share menu's sheet.
 */
export function StackLinkPanel({
	id,
	text,
	title,
}: {
	id: string;
	/** The prefilled post. */
	text: string;
	title: string;
}) {
	const ref = useShareRef();
	const target = useMemo(
		() => ({
			campaign: "stack" as const,
			path: sharedStackPath(id),
			ref,
			text,
			title,
		}),
		[id, ref, text, title]
	);
	const url = useMemo(() => buildDirectShareUrl(target, "copy"), [target]);
	const links = useMemo(() => buildShareLinks(target), [target]);
	const { copied, copy } = useCopy(url);
	const [canNativeShare, setCanNativeShare] = useState(false);

	useEffect(() => {
		setCanNativeShare(typeof navigator.share === "function");
	}, []);

	const nativeShare = async () => {
		try {
			await navigator.share({
				text,
				title,
				url: buildDirectShareUrl(target, "native"),
			});
		} catch {
			// closed without sharing
		}
	};

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<div className="flex min-w-0 items-center gap-2 rounded-full bg-frame py-1.5 pr-1.5 pl-4">
				<span className="min-w-0 flex-1 truncate text-[13.5px] text-foreground">
					{url.replace(SCHEME, "").split("?")[0]}
				</span>
				<button
					className={cn(PANEL_ACTION_SOLID, "h-8 px-3.5")}
					onClick={copy}
					type="button"
				>
					{copied ? (
						<Check aria-hidden="true" className="size-3.5" />
					) : (
						<Link2 aria-hidden="true" className="size-3.5" />
					)}
					<span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
				</button>
			</div>
			<ul className="grid grid-cols-5 gap-x-1">
				{links.slice(0, NETWORK_TILES).map((link) => (
					<li className="min-w-0" key={link.network}>
						<ShareTile link={link} />
					</li>
				))}
			</ul>
			{canNativeShare && (
				<button
					className={cn(SECONDARY_ACTION, "w-full sm:hidden")}
					onClick={nativeShare}
					type="button"
				>
					<Share2 aria-hidden="true" className="size-4" />
					Share with another app
				</button>
			)}
		</div>
	);
}
