import { cn } from "@updatenight/ui/lib/utils";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";

/**
 * The foot of an onboarding step: one main action and a quiet Skip. It stays
 * in reach while the tiles scroll, in the page colour, so it only shows as a
 * shape while tiles pass under it. The tiles show what is picked; the count
 * is for screen readers.
 */
export function StepActions({
	count,
	disabled,
	label,
	last,
	onContinue,
	onSkip,
}: {
	/** Picks so far, over all steps. */
	count: number;
	disabled: boolean;
	/** Other words for the main action, when the step saves something. */
	label?: string;
	/** The last step opens the feed. */
	last: boolean;
	onContinue: () => void;
	onSkip: () => void;
}) {
	return (
		<div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 mt-6 ml-auto flex w-fit items-center gap-1 rounded-full bg-background p-1.5 lg:bottom-6">
			<p aria-live="polite" className="sr-only">
				{count} selected
			</p>
			<button
				className={cn(
					SECONDARY_ACTION,
					"h-11 cursor-pointer bg-transparent text-foreground/60 hover:bg-frame hover:text-foreground"
				)}
				disabled={disabled}
				onClick={onSkip}
				type="button"
			>
				Skip
			</button>
			<button
				className={cn(PRIMARY_ACTION, "h-11 cursor-pointer")}
				disabled={disabled}
				onClick={onContinue}
				type="button"
			>
				{label ?? (last ? "Show my feed" : "Continue")}
			</button>
		</div>
	);
}
