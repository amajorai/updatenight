"use client";

import { cn } from "@updatenight/ui/lib/utils";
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
