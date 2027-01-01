"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { FLOAT_BOTTOM } from "@updatenight/ui/lib/floating-sheet";
import { cn } from "@updatenight/ui/lib/utils";
import { Ellipsis, Image as ImageIcon, Share2, X } from "lucide-react";
import { usePathname } from "next/navigation";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { CopyLink } from "./copy-link";
import {
	NETWORK_HUES,
	NETWORK_LABELS,
	NetworkIcon,
	type ShareNetwork,
} from "./network-icons";
import type { ShareLink } from "./types";

/**
 * One network as a plain link: a tile and a label. The tile is neutral until
 * you point at it, then it takes the network's own hue.
 */
export function ShareTile({
	link,
	onShare,
	showLabel = true,
	size = 44,
}: {
	link: ShareLink;
	onShare?: (network: ShareNetwork) => void;
	showLabel?: boolean;
	size?: number;
}) {
	const hue = NETWORK_HUES[link.network];
	const external = link.network !== "email";
	return (
		<a
			aria-label={
				showLabel ? undefined : `Share on ${NETWORK_LABELS[link.network]}`
			}
			className="group/tile flex flex-col items-center gap-1.5 rounded-[14px] outline-none"
			href={link.href}
			onClick={() => onShare?.(link.network)}
			rel={external ? "noopener noreferrer" : undefined}
			target={external ? "_blank" : undefined}
			title={showLabel ? undefined : NETWORK_LABELS[link.network]}
		>
			<span
				className="un-share-tile grid place-items-center rounded-[14px] group-focus-visible/tile:ring-2 group-focus-visible/tile:ring-foreground/40"
				style={
					{
						"--c": hue === null ? 0 : 0.06,
						"--h": hue ?? 0,
						height: size,
						width: size,
					} as CSSProperties
				}
			>
				<NetworkIcon
					network={link.network}
					style={{ height: size * 0.41, width: size * 0.41 }}
				/>
			</span>
			{showLabel && (
				<span className="max-w-full truncate text-[11.5px] text-foreground/60 group-hover/tile:text-foreground">
					{link.network === "hackernews" ? "HN" : NETWORK_LABELS[link.network]}
				</span>
			)}
		</a>
	);
}

/**
 * The share menu. It is a `<details>` element, so it opens and its links work
 * before any script runs; script adds closing on Escape and on a click outside.
 * From 640 px up it is a popover under the trigger. Below that it is the phone
 * drawer, and before any script runs a sheet at the bottom of the screen.
 */
export function ShareMenu({
	url,
	title,
	text,
	links,
	onCopy,
	onShare,
	onNativeShare,
	onStudio,
	kindLabel = "page",
	align = "end",
	defaultOpen = false,
	trigger,
	triggerClassName,
	className,
}: {
	/** The address to copy, with UTM and ref already added. */
	url: string;
	/** What is being shared, such as the tool's name. */
	title: string;
	/** The prefilled post text, shown so people know what will be posted. */
	text?: string;
	links: ShareLink[];
	onCopy?: () => void;
	onShare?: (network: ShareNetwork) => void;
	/** Pass this where `navigator.share` exists; the sheet then offers "More apps". */
	onNativeShare?: () => void;
	/** Pass this where the item has a share card; the menu then leads with "Share image". */
	onStudio?: () => void;
	/** Finishes "Share this ...": tool, story, deal. */
	kindLabel?: string;
	/** Which edge of the trigger the popover lines up with. */
	align?: "start" | "end";
	defaultOpen?: boolean;
	/** Replaces the default "Share" button content. */
	trigger?: ReactNode;
	triggerClassName?: string;
	className?: string;
}) {
	const pathname = usePathname();
	const shownAt = useRef(pathname);
	const [open, setOpen] = useState(defaultOpen);
	const root = useRef<HTMLDetailsElement>(null);
	const phone = useIsPhone();

	// Opened before the scripts ran: the drawer takes over from the sheet.
	useEffect(() => {
		if (phone && root.current?.open) {
			root.current.open = false;
			setOpen(true);
		}
	}, [phone]);

	// A new page (a link, Back or Forward) closes the sheet, so it never stays
	// up over a page it was not opened on.
	useEffect(() => {
		if (shownAt.current !== pathname) {
			shownAt.current = pathname;
			setOpen(false);
		}
	}, [pathname]);

	useEffect(() => {
		// The drawer closes itself.
		if (!open || phone) {
			return;
		}
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setOpen(false);
				root.current?.querySelector("summary")?.focus();
			}
		};
		const onDown = (e: PointerEvent) => {
			if (root.current && !root.current.contains(e.target as Node)) {
				setOpen(false);
			}
		};
		document.addEventListener("keydown", onKey);
		document.addEventListener("pointerdown", onDown);
		return () => {
			document.removeEventListener("keydown", onKey);
			document.removeEventListener("pointerdown", onDown);
		};
	}, [open, phone]);

	const kind = `Share this ${kindLabel}`;
	const content = (
		<>
			{onStudio && (
				<button
					className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-foreground/[0.06] font-medium text-[14px] text-foreground transition-colors hover:bg-foreground/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
					onClick={() => {
						setOpen(false);
						onStudio();
					}}
					type="button"
				>
					<ImageIcon aria-hidden="true" className="size-4" />
					Share image
				</button>
			)}
			<CopyLink onCopy={onCopy} url={url} />

			<ul className="grid grid-cols-5 gap-x-1 gap-y-3">
				{links.map((link) => (
					<li className="min-w-0" key={link.network}>
						<ShareTile link={link} onShare={onShare} />
					</li>
				))}
			</ul>

			{text && (
				<p className="rounded-xl bg-foreground/[0.035] px-3 py-2.5 text-[12.5px] text-foreground/70 leading-snug">
					<span className="mr-1.5 font-medium text-[10.5px] text-foreground/60 uppercase tracking-[0.1em]">
						Post says
					</span>
					{text}
				</p>
			)}
		</>
	);
	const moreApps = onNativeShare && (
		<button
			className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-foreground/[0.06] font-medium text-[14px] text-foreground sm:hidden"
			onClick={onNativeShare}
			type="button"
		>
			<Ellipsis className="size-4" />
			More apps
		</button>
	);

	return (
		<details
			className={cn("un-share relative inline-block", className)}
			onToggle={(e) => {
				if (!phone) {
					setOpen(e.currentTarget.open);
				}
			}}
			open={open && !phone}
			ref={root}
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: a summary is a button, a phone opens the drawer with it */}
			<summary
				className={cn(
					"inline-flex h-9 cursor-pointer select-none items-center gap-1.5 rounded-full bg-frame px-3.5 font-medium text-[13.5px] text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-foreground/40",
					open && "bg-frame-hover",
					triggerClassName
				)}
				onClick={(e) => {
					if (phone) {
						e.preventDefault();
						setOpen(true);
					}
				}}
			>
				{trigger ?? (
					<>
						<Share2 aria-hidden="true" className="size-4" />
						Share
					</>
				)}
			</summary>

			{/* Phone only: the page dims behind the sheet. */}
			<div
				aria-hidden="true"
				className="un-share-scrim fixed inset-0 z-40 bg-black/50 sm:hidden"
				onClick={() => setOpen(false)}
			/>

			<div
				aria-label={`Share ${title}`}
				className={cn(
					FLOAT_BOTTOM,
					"un-share-panel fixed z-50 flex max-h-[50dvh] flex-col gap-3.5 rounded-[28px] bg-popover px-4 pt-2.5 pb-5 text-left text-popover-foreground shadow-[0_-12px_40px_-12px_rgb(0_0_0/0.35)]",
					"sm:absolute sm:inset-x-auto sm:top-full sm:bottom-auto sm:mt-2 sm:max-h-none sm:w-[348px] sm:gap-3 sm:rounded-[20px] sm:p-3.5 sm:shadow-[0_18px_50px_-18px_rgb(0_0_0/0.35)] sm:ring-1 sm:ring-foreground/10",
					align === "end" ? "sm:right-0" : "sm:left-0"
				)}
				role="dialog"
				style={
					{
						"--un-share-origin": align === "end" ? "top right" : "top left",
					} as CSSProperties
				}
			>
				<span
					aria-hidden="true"
					className="mx-auto h-1 w-9 shrink-0 rounded-full bg-foreground/15 sm:hidden"
				/>

				<div className="flex shrink-0 items-start gap-3">
					<div className="min-w-0 flex-1">
						<p className="font-medium text-[11px] text-foreground/60 uppercase tracking-[0.1em]">
							{kind}
						</p>
						<p className="truncate font-semibold text-[16px] text-foreground tracking-tight sm:text-[15px]">
							{title}
						</p>
					</div>
					<button
						aria-label="Close"
						className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground/[0.06] text-foreground/60 hover:text-foreground sm:hidden"
						onClick={() => setOpen(false)}
						type="button"
					>
						<X className="size-4" />
					</button>
				</div>

				{/* This part scrolls, the title, Close and More apps stay put. */}
				<div className="-mx-4 flex min-h-0 flex-col gap-3.5 overflow-y-auto overscroll-contain px-4 sm:mx-0 sm:gap-3 sm:overflow-visible sm:px-0">
					{content}
				</div>

				{moreApps}
			</div>

			{phone && (
				<Credenza onOpenChange={setOpen} open={open}>
					<CredenzaContent
						aria-label={`Share ${title}`}
						className="gap-3.5 px-4"
						data-share-drawer=""
					>
						<CredenzaHeader className="gap-0">
							<p className="font-medium text-[11px] text-foreground/60 uppercase tracking-[0.1em]">
								{kind}
							</p>
							<CredenzaTitle className="truncate text-[16px] leading-normal">
								{title}
							</CredenzaTitle>
						</CredenzaHeader>
						{content}
						{moreApps && <CredenzaFooter>{moreApps}</CredenzaFooter>}
					</CredenzaContent>
				</Credenza>
			)}
		</details>
	);
}
