"use client";

import { Switch } from "@updatenight/ui/components/switch";
import { cn } from "@updatenight/ui/lib/utils";
import { useId } from "react";

/** "Allow reactions", for what is being written and the replies to it. */
export function ReactionSwitch({
	className,
	disabled,
	on,
	onChange,
}: {
	className?: string;
	disabled?: boolean;
	on: boolean;
	onChange: (on: boolean) => void;
}) {
	const id = useId();
	return (
		<label
			className={cn(
				"inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-muted pr-2.5 pl-3 text-[13px] text-foreground/65 transition-colors hover:text-foreground",
				className
			)}
			htmlFor={id}
		>
			Allow reactions
			<Switch
				checked={on}
				disabled={disabled}
				id={id}
				onCheckedChange={onChange}
				size="sm"
			/>
		</label>
	);
}
