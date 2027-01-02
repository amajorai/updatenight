"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, Download, Link2, Share } from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { LazyPictureSkeleton } from "@/src/components/skeletons/lazy-picture-skeleton";
import { useShareRef } from "@/src/lib/referral/use-share-ref";
import {
	buildCaptions,
	type CaptionNetwork,
	captionUrl,
	cardFileName,
	type ShareSubject,
} from "@/src/lib/share/captions";
import type { ShareEventNetwork } from "@/src/lib/share/events";
import { buildDirectShareUrl } from "@/src/lib/share/links";
import { useCopy } from "./copy-link";
import { StudioCaption } from "./share-studio-caption";

/**
 * The card as a file for the share sheet, fetched once the studio opens so
 * Share works in the same tap. Null until then, and where the browser cannot
 * share files: the Share button only shows when it will work.
 */
function useCardFile(
	{ card, kind, title }: Pick<ShareSubject, "card" | "kind" | "title">,
	open: boolean
): File | null {
	const [file, setFile] = useState<File | null>(null);
	useEffect(() => {
		if (!open || typeof navigator.canShare !== "function") {
			return;
		}
		const controller = new AbortController();
		fetch(card, { signal: controller.signal })
			.then((res) => (res.ok ? res.blob() : Promise.reject(res.status)))
			.then((blob) => {
				const next = new File([blob], cardFileName({ kind, title }), {
					type: "image/jpeg",
				});
				if (navigator.canShare({ files: [next] })) {
					setFile(next);
				}
			})
			.catch(() => {
				// No file: the share sheet button stays hidden.
			});
		return () => controller.abort();
	}, [card, kind, open, title]);
	return file;
}

/**
 * Card and caption: one column on phones that is never wider than the drawer
 * (so the pill row scrolls sideways inside it), card left and caption right
 * from 640px.
 */
export const STUDIO_GRID =
	"grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] sm:items-start sm:gap-6";

/** A caption network as the share counter knows it: plain text is a copy. */
function eventNetwork(network: CaptionNetwork): ShareEventNetwork {
	return network === "plain" ? "copy" : network;
}

/**
 * Share Studio: the item's share card, a caption for each network written
 * from the item's own data, and the ways out (download, copy the link, the
 * share sheet with the image). A dialog from 640px up, a drawer of at most
 * half the screen on phones.
 */
export function ShareStudio({
	onOpenChange,
	onShared,
	open,
	subject,
}: {
	onOpenChange: (open: boolean) => void;
	/** Count a share: a caption copied or posted, the link copied, the sheet used. */
	onShared?: (network: ShareEventNetwork) => void;
	open: boolean;
	subject: ShareSubject;
}) {
	const ref = useShareRef();
	const captions = useMemo(() => buildCaptions(subject, ref), [subject, ref]);
	const [network, setNetwork] = useState<CaptionNetwork>("x");
	const [edits, setEdits] = useState<Partial<Record<CaptionNetwork, string>>>(
		{}
	);
	const [card, setCard] = useState<"loading" | "ready" | "failed">("loading");
	const file = useCardFile(subject, open);
	const text = edits[network] ?? captions[network];
	const link = buildDirectShareUrl(
		{ campaign: subject.kind, path: subject.path, ref },
		"copy"
	);
	const linkCopy = useCopy(link, () => onShared?.("copy"));

	async function shareCard() {
		if (!file) {
			return;
		}
		try {
			await navigator.share({ files: [file], text, title: subject.title });
			onShared?.("native");
		} catch {
			// closed without sharing
		}
	}

	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="gap-5 sm:max-h-[calc(100dvh-2rem)] sm:max-w-[880px] sm:overflow-y-auto sm:shadow-[0_18px_50px_-18px_rgb(0_0_0/0.35)] sm:ring-foreground/10">
				<CredenzaHeader>
					<CredenzaTitle>Share image</CredenzaTitle>
					<CredenzaDescription className="truncate">
						{subject.title}
					</CredenzaDescription>
				</CredenzaHeader>

				<div className={STUDIO_GRID}>
					{card === "failed" ? (
						<p className="rounded-xl bg-frame px-4 py-6 text-center text-[13px] text-foreground/60">
							The image did not load. The captions and link still work.
						</p>
					) : (
						<div className="flex justify-center sm:block">
							<div className="relative overflow-hidden rounded-xl bg-frame">
								{card === "loading" && (
									<LazyPictureSkeleton className="absolute inset-0" />
								)}
								<Image
									alt={`Share image: ${subject.title}`}
									className="block h-auto max-h-[15dvh] w-auto max-w-full sm:max-h-none sm:w-full"
									height={630}
									onError={() => setCard("failed")}
									onLoad={() => setCard("ready")}
									src={subject.card}
									unoptimized
									width={1200}
								/>
							</div>
						</div>
					)}

					<StudioCaption
						network={network}
						onChange={(value) =>
							setEdits((current) => ({ ...current, [network]: value }))
						}
						onNetworkChange={setNetwork}
						onShared={(item) => onShared?.(eventNetwork(item))}
						text={text}
						url={captionUrl(subject, network, ref)}
					/>
				</div>

				<CredenzaFooter className="flex-row items-center">
					{card !== "failed" && (
						<a
							className={cn(
								buttonVariants({ size: "lg", variant: "secondary" }),
								!file && "flex-1 sm:flex-none"
							)}
							download={cardFileName(subject)}
							href={subject.card}
						>
							<Download aria-hidden="true" />
							Download
						</a>
					)}
					<Button
						className={cn(!file && "flex-1 sm:flex-none")}
						onClick={linkCopy.copy}
						size="lg"
						type="button"
						variant="secondary"
					>
						{linkCopy.copied ? (
							<Check aria-hidden="true" />
						) : (
							<Link2 aria-hidden="true" />
						)}
						{linkCopy.copied ? "Copied" : "Copy link"}
					</Button>
					{file && (
						<Button
							className="flex-1 sm:flex-none"
							onClick={shareCard}
							size="lg"
							type="button"
						>
							<Share aria-hidden="true" />
							Share
						</Button>
					)}
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}
