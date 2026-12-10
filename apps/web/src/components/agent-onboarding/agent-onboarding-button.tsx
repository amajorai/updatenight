"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	PRIMARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { openAgentOnboarding } from "@/src/lib/agent-onboarding-events";
import { AgentLogoRow } from "./agent-logo";

export const ONBOARD_AGENT_LABEL = "Onboard your agent";

/**
 * A button that opens the "Onboard your agent" dialog. With `logos`, the
 * marks of a few agents lead the label; it names the colour behind them
 * (the button's own fill), so each mark is cut out of the button.
 */
export function AgentOnboardingButton({
	children = ONBOARD_AGENT_LABEL,
	className,
	logoChip,
	logos,
}: {
	children?: string;
	className?: string;
	/** The fill of each mark's chip, when the button's fill is the default one. */
	logoChip?: string;
	logos?: string;
}) {
	return (
		<button
			aria-haspopup="dialog"
			className={cn("group/onboard", className)}
			onClick={openAgentOnboarding}
			type="button"
		>
			{logos && <AgentLogoRow chip={logoChip} ring={logos} small />}
			{children}
		</button>
	);
}

/**
 * The invitation on the home page: a soft frame with one line on what it is
 * and the button. `layout="row"` is the slim strip over the feed on small
 * screens, where the right column is hidden.
 */
export function AgentOnboardingCard({
	className,
	layout = "column",
}: {
	className?: string;
	layout?: "column" | "row";
}) {
	const row = layout === "row";
	return (
		<section
			className={cn(
				row
					? "flex items-center justify-between gap-3 rounded-2xl bg-frame p-4 py-3"
					: // The same thin-edged frame as the cards of the home rail below it.
						"rounded-[22px] bg-frame p-1.5",
				className
			)}
		>
			<div className={cn("min-w-0", !row && "px-2.5 pt-2.5")}>
				{!row && <AgentLogoRow className="mb-2.5" />}
				<h2 className={cn(SECTION_TITLE, row && "flex items-center gap-2")}>
					{row && <AgentLogoRow small />}
					Onboard your agent
				</h2>
				<p className="mt-0.5 text-[13px] text-foreground/55 leading-5">
					{row
						? "Our catalog and news in Claude, Codex or Cursor."
						: "Give Claude, Codex, Cursor or any AI agent the Update Night catalog and news. One prompt, no key."}
				</p>
			</div>
			<AgentOnboardingButton
				className={cn(
					PRIMARY_ACTION,
					"cursor-pointer",
					row ? "h-9 px-4 text-[13.5px]" : "mt-3 w-full"
				)}
			>
				{row ? "Set up" : ONBOARD_AGENT_LABEL}
			</AgentOnboardingButton>
		</section>
	);
}
