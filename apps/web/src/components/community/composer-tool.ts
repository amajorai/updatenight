import { cn } from "@updatenight/ui/lib/utils";

/** A round icon button in the composer's toolbar; `on` while it applies. */
export function toolButtonClass(on = false): string {
	return cn(
		"flex size-8 shrink-0 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
		on
			? "bg-background text-foreground"
			: "text-foreground/45 hover:bg-background hover:text-foreground"
	);
}
