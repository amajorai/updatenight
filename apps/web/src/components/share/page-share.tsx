"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { recordSignal } from "@/src/lib/for-you-signals";
import { useShareRef } from "@/src/lib/referral/use-share-ref";
import type { ShareEvent, ShareEventNetwork } from "@/src/lib/share/events";
import {
	buildDirectShareUrl,
	buildShareLinks,
	type SharePageKind,
} from "@/src/lib/share/links";
import { recordShare } from "@/src/lib/share/record-share";
import { SHARE_KIND_LABELS, shareText } from "@/src/lib/share/text";
import { ShareBar } from "./share-bar";
import { ShareMenu } from "./share-menu";

export interface PageShareProps {
	align?: "start" | "end";
	className?: string;
	/** Count shares of this listing. Leave out for pages that are not counted. */
	count?: Pick<ShareEvent, "kind" | "slug">;
	kind: SharePageKind;
	/** The catalog entry shared, so For you learns from the share. */
	learnEntryId?: string;
	/** Path on this site, such as `/tools/fernwright`. */
	path: string;
	/** A tagline for the prefilled post. */
	tagline?: string | null;
	/** The prefilled post. Defaults to the visitor line for the kind. */
	text?: string;
	title: string;
	/** Replaces the Share button's content, such as "Share your listing". */
	trigger?: ReactNode;
	triggerClassName?: string;
	/** "menu" is the Share button, "bar" the row with the first networks. */
	variant?: "menu" | "bar";
}

/**
 * The share menu of a public page, wired up: UTM links per network, the
 * visitor's referral code when there is one, the phone's share sheet where
 * it exists, and a share count for listings. The links are plain links, so
 * they work before any script runs.
 */
export function PageShare({
	align = "end",
	className,
	count,
	kind,
	learnEntryId,
	path,
	tagline,
	text,
	title,
	trigger,
	triggerClassName,
	variant = "menu",
}: PageShareProps) {
	const ref = useShareRef();
	const post = text ?? shareText({ kind, name: title, tagline });
	const target = useMemo(
		() => ({ path, campaign: kind, ref, text: post, title }),
		[path, kind, ref, post, title]
	);
	const links = useMemo(() => buildShareLinks(target), [target]);
	const url = useMemo(() => buildDirectShareUrl(target, "copy"), [target]);
	const [canNativeShare, setCanNativeShare] = useState(false);

	useEffect(() => {
		setCanNativeShare(typeof navigator.share === "function");
	}, []);

	const countShare = (network: ShareEventNetwork) => {
		if (learnEntryId) {
			recordSignal("share", { id: learnEntryId, type: "entry" });
		}
		if (count) {
			recordShare({ ...count, network }).catch(() => {
				// counting never gets in the way of sharing
			});
		}
	};

	const nativeShare = async () => {
		try {
			await navigator.share({
				title,
				text: post,
				url: buildDirectShareUrl(target, "native"),
			});
			countShare("native");
		} catch {
			// closed without sharing
		}
	};

	const shared = {
		align,
		className,
		kindLabel: SHARE_KIND_LABELS[kind],
		links,
		onCopy: () => countShare("copy"),
		onNativeShare: canNativeShare ? nativeShare : undefined,
		onShare: countShare,
		text: post,
		title,
		url,
	};

	return variant === "bar" ? (
		<ShareBar {...shared} />
	) : (
		<ShareMenu
			{...shared}
			trigger={trigger}
			triggerClassName={triggerClassName}
		/>
	);
}
