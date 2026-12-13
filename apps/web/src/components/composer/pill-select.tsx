"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import {
	Select,
	SelectContent,
	SelectItem,
} from "@updatenight/ui/components/select";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronDown } from "lucide-react";
import { useRef } from "react";

export interface PillChoice {
	label: string;
	value: string;
}

/**
 * A quiet pill that opens the site's own list of choices, the same menu as
 * everywhere else on Update Night. `onHeldChange` lets the composer keep its
 * row unfolded while the list, which sits outside the card, is open, and until
 * it has fully closed and handed the focus back to the pill.
 */
export function PillSelect({
	choices,
	className,
	label,
	onHeldChange,
	onValueChange,
	value,
}: {
	choices: PillChoice[];
	className?: string;
	label: string;
	onHeldChange: (held: boolean) => void;
	onValueChange: (value: string) => void;
	value: string;
}) {
	const trigger = useRef<HTMLButtonElement>(null);
	const giveBack = useRef(false);
	return (
		<Select
			items={choices}
			onOpenChange={(open, details) => {
				if (open) {
					onHeldChange(true);
				} else {
					// A click elsewhere or a Tab away means the person moved on; a
					// pick, Escape or a second press on the pill means they stay.
					giveBack.current =
						details.reason !== "outside-press" &&
						details.reason !== "focus-out";
				}
			}}
			onOpenChangeComplete={(open) => {
				if (!open) {
					// The list is gone, so the focus would fall to the page and fold
					// the row; hand it back to the pill first.
					if (giveBack.current) {
						trigger.current?.focus({ preventScroll: true });
					}
					giveBack.current = false;
					onHeldChange(false);
				}
			}}
			onValueChange={(next) => {
				if (typeof next === "string") {
					onValueChange(next);
				}
			}}
			value={value}
		>
			<SelectPrimitive.Trigger
				aria-label={label}
				className={cn(
					"inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-background pr-2.5 pl-3 text-[13px] text-foreground/65 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:text-foreground",
					className
				)}
				ref={trigger}
			>
				<SelectPrimitive.Value className="truncate" />
				<ChevronDown
					aria-hidden="true"
					className="size-3.5 shrink-0 text-foreground/40"
				/>
			</SelectPrimitive.Trigger>
			<SelectContent
				align="start"
				alignItemWithTrigger={false}
				// As wide as the longest choice, so a long project name is not cut.
				className="w-max min-w-44 max-w-(--available-width) rounded-2xl p-1"
			>
				{choices.map((choice) => (
					<SelectItem
						className="rounded-xl py-1.5 font-normal text-[13.5px]"
						key={choice.value}
						value={choice.value}
					>
						{choice.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
