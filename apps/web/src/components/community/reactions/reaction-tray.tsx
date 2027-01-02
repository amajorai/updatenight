"use client";

import { LIKE_EMOJI, QUICK_REACTIONS } from "@updatenight/types";
import { Popover, PopoverContent } from "@updatenight/ui/components/popover";
import { cn } from "@updatenight/ui/lib/utils";
import { Plus } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type KeyboardEvent, type RefObject, useRef } from "react";
import type { Reactions } from "./use-post-reactions";

/** The feel of the BeUI reaction picker: a quick rise, a springy hover. */
const STAGGER = 0.035;
const RISE = {
	damping: 22,
	mass: 0.6,
	stiffness: 520,
	type: "spring",
} as const;
const HOVER = {
	damping: 26,
	mass: 0.5,
	stiffness: 600,
	type: "spring",
} as const;

/** The tray keeps this far from the edges of the screen. */
const EDGE = 8;

/**
 * 36 px with a mouse and a finger wide (44 px) on touch; on the smallest
 * phones the seven buttons share the width there is.
 */
const SLOT =
	"flex size-9 pointer-coarse:size-[min(2.75rem,calc((100vw-1.75rem)/7))] shrink-0 cursor-pointer touch-manipulation select-none items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** How the tray was opened: a held heart, or the "Add reaction" button. */
export type TrayFrom = "button" | "hold";

function moveFocus(event: KeyboardEvent<HTMLElement>) {
	const buttons = [...event.currentTarget.querySelectorAll("button")];
	const at = buttons.indexOf(event.target as HTMLButtonElement);
	const to = {
		ArrowLeft: at <= 0 ? buttons.length - 1 : at - 1,
		ArrowRight: (at + 1) % buttons.length,
		End: buttons.length - 1,
		Home: 0,
	}[event.key];
	if (to !== undefined) {
		event.preventDefault();
		buttons[to]?.focus();
	}
}

/**
 * The small tray over the heart: the heart itself, five quick reactions and
 * a plus for every other emoji. It stands above the heart, inside the screen,
 * and under it when there is no room above.
 */
export function ReactionTray({
	button,
	from,
	heart,
	isHeld,
	liked,
	list,
	onClose,
	onLike,
	onMore,
	onPick,
}: {
	/** The "Add reaction" button. */
	button: RefObject<HTMLButtonElement | null>;
	/** How it was opened; null while it is closed. */
	from: TrayFrom | null;
	heart: RefObject<HTMLButtonElement | null>;
	/** Whether the press that opened the tray is the last one on the heart. */
	isHeld: () => boolean;
	liked: boolean;
	list: Reactions["list"];
	onClose: () => void;
	onLike: (from: Element) => void;
	onMore: () => void;
	onPick: (emoji: string, from: Element) => void;
}) {
	const popup = useRef<HTMLDivElement>(null);
	// The full picker takes the focus over, so the tray must not give it back.
	const handedOver = useRef(false);
	const opener = useRef(from);
	opener.current = from ?? opener.current;
	const still = useReducedMotion();
	// While the tray fades out it keeps the focus for a moment: a second Enter
	// must not take the reaction back.
	const isClosing = from === null;
	const mine = new Set(list.filter((one) => one.mine).map((one) => one.emoji));

	const slots = [
		{
			emoji: LIKE_EMOJI,
			label: "Like",
			on: liked,
			pick: (target: Element) => onLike(target),
		},
		...QUICK_REACTIONS.map((emoji) => ({
			emoji,
			label: `React with ${emoji}`,
			on: mine.has(emoji),
			pick: (target: Element) => onPick(emoji, target),
		})),
	];

	const enter = (index: number) =>
		still
			? {}
			: {
					animate: {
						opacity: 1,
						scale: 1,
						transition: { ...RISE, delay: index * STAGGER },
						y: 0,
					},
					initial: { opacity: 0, scale: 0.6, y: 12 },
					transition: HOVER,
					whileHover: { scale: 1.22, y: -4 },
					whileTap: { scale: 0.92 },
				};

	return (
		<Popover
			onOpenChange={(open, details) => {
				if (open) {
					return;
				}
				// Letting go of the held heart is no press outside, and the button
				// that opened the tray closes it itself.
				const target = details.event.target as Node | null;
				const own =
					(isHeld() && heart.current?.contains(target)) ||
					button.current?.contains(target);
				if (details.reason === "outside-press" && own) {
					details.cancel();
					return;
				}
				onClose();
			}}
			open={from !== null}
		>
			<PopoverContent
				align="start"
				alignOffset={-6}
				anchor={heart}
				aria-label="Add a reaction"
				className="w-auto flex-row gap-0 rounded-full p-1"
				collisionPadding={EDGE}
				finalFocus={() => {
					if (handedOver.current) {
						handedOver.current = false;
						return false;
					}
					return opener.current === "button" ? button.current : heart.current;
				}}
				initialFocus={from === "hold" ? popup : undefined}
				onKeyDown={moveFocus}
				ref={popup}
				side="top"
				sideOffset={6}
			>
				{slots.map(({ emoji, label, on, pick }, index) => (
					<motion.button
						aria-label={label}
						aria-pressed={on}
						className={cn(SLOT, on && "bg-foreground/10")}
						key={emoji}
						onClick={(event) => {
							if (isClosing) {
								return;
							}
							pick(event.currentTarget);
							onClose();
						}}
						type="button"
						{...enter(index)}
					>
						<span aria-hidden="true" className="text-[22px] leading-none">
							{emoji}
						</span>
					</motion.button>
				))}
				<motion.button
					aria-label="More emoji"
					className={cn(
						SLOT,
						"text-foreground/60 transition-colors hover:text-foreground"
					)}
					onClick={() => {
						if (isClosing) {
							return;
						}
						handedOver.current = true;
						onClose();
						onMore();
					}}
					type="button"
					{...enter(slots.length)}
				>
					<span className="flex size-7 items-center justify-center rounded-full bg-foreground/8">
						<Plus aria-hidden="true" className="size-4" />
					</span>
				</motion.button>
			</PopoverContent>
		</Popover>
	);
}
