"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import {
	PRIMARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	ONBOARD_CARD_CLOSED_EVENT,
	onboardCardClosed,
	onboardCardCookie,
} from "@/src/lib/agent-onboarding-card";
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

/** The cross of the card: quiet on the frame, a full 36px to tap. */
const CARD_CLOSE =
	"flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/45 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Hidden on this page already. A return to the home page without a reload
 * draws the page the browser kept, which still has the card: this leaves it
 * out from the first frame.
 */
let closedOnThisPage = false;

/**
 * The invitation on the home page: a soft frame with one line on what it is
 * and the button. `layout="row"` is the slim strip over the feed on small
 * screens, where the right column is hidden. The cross hides both for good in
 * this browser; the server then leaves them out (see the home page), and the
 * dialog stays in the account menu.
 */
export function AgentOnboardingCard({
	className,
	layout = "column",
}: {
	className?: string;
	layout?: "column" | "row";
}) {
	const [closed, setClosed] = useState(closedOnThisPage);

	useEffect(() => {
		// A copy of the page kept for offline use may still carry the card.
		if (onboardCardClosed(document.cookie)) {
			setClosed(true);
		}
		const hide = () => setClosed(true);
		window.addEventListener(ONBOARD_CARD_CLOSED_EVENT, hide);
		return () => window.removeEventListener(ONBOARD_CARD_CLOSED_EVENT, hide);
	}, []);

	function close() {
		closedOnThisPage = true;
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser yet
		document.cookie = onboardCardCookie(window.location.protocol === "https:");
		window.dispatchEvent(new Event(ONBOARD_CARD_CLOSED_EVENT));
	}

	if (closed) {
		return null;
	}

	const row = layout === "row";
	const closeButton = (
		<button
			aria-label="Hide this and do not show again"
			className={cn(CARD_CLOSE, row ? "-mr-1.5" : "absolute top-2.5 right-2.5")}
			onClick={close}
			title="Hide"
			type="button"
		>
			<X aria-hidden="true" className="size-4" />
		</button>
	);
	return (
		<section
			className={cn(
				row
					? "flex items-center justify-between gap-3 rounded-2xl bg-frame p-4 py-3"
					: // The same thin-edged frame as the cards of the home rail below it.
						"relative rounded-[22px] bg-frame p-1.5",
				className
			)}
		>
			{!row && closeButton}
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
			{row && closeButton}
		</section>
	);
}
