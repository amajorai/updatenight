"use client";

import { updateNightToolLinks } from "@updatenight/ui/components/user-menu-content";
import { cn } from "@updatenight/ui/lib/utils";
import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
	CARD,
	CARD_ACTION,
	CARD_TEXT,
	ROW,
	RowText,
} from "@/src/components/community/home-rail-parts";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import {
	ONBOARD_CARD_CLOSED_EVENT,
	onboardCardClosed,
	onboardCardCookie,
} from "@/src/lib/agent-onboarding-card";
import { DOCS_URL } from "@/src/lib/site";
import { useWelcomeVisible } from "@/src/lib/welcome-visible";
import { AgentOnboardingButton } from "./agent-onboarding-button";

/** The rows of the card in their order: the docs page, and what it is for. */
const TOOL_LINES = [
	["mcp", "Search tools and news from any agent. No key."],
	["skill", "Your agent looks here when you ask for tools."],
	["cli", "Browse tools and news in your terminal."],
] as const;

/** The names, icons and links are those of the account menu. */
const TOOL_ROWS = TOOL_LINES.flatMap(([page, line]) => {
	const href = `${DOCS_URL}/${page}`;
	const link = updateNightToolLinks(DOCS_URL).find(
		(item) => item.href === href
	);
	return link ? [{ href, Icon: link.icon, label: link.label, line }] : [];
});

/** The cross of the card: quiet on the frame, a full 36px to tap. */
const CARD_CLOSE =
	"absolute top-1.5 right-1.5 flex size-9 cursor-pointer items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Hidden on this page already. A return to the home page without a reload
 * draws the page the browser kept, which still has the card: this leaves it
 * out from the first frame.
 */
let closedOnThisPage = false;

/**
 * The card of the home page for the MCP server, the agent skill and the CLI,
 * each row a link to its docs page. The button that opens the setup dialog
 * shows only while the welcome banner is closed, as the banner has the same
 * one. The page holds the card twice, in the right column and, on screens
 * without that column, in the feed; only one of them shows. The cross hides
 * both for good in this browser; the server then leaves them out (see the
 * home page), and the dialog stays in the account menu.
 */
export function AgentOnboardingCard({
	className,
	welcome,
}: {
	className?: string;
	/** The page came with the welcome banner. */
	welcome: boolean;
}) {
	const [closed, setClosed] = useState(closedOnThisPage);
	const bannerShows = useWelcomeVisible(welcome);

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
	return (
		<section className={cn(CARD, "relative", className)}>
			<h2 className={cn(SECTION_TITLE, CARD_TEXT, "pt-2.5 pr-10 pb-1.5")}>
				Update Night in your agent and terminal
			</h2>
			<button
				aria-label="Hide this and do not show again"
				className={CARD_CLOSE}
				onClick={close}
				title="Hide"
				type="button"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
			{TOOL_ROWS.map(({ href, Icon, label, line }) => (
				<Link className={ROW} href={href} key={href}>
					<span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-background">
						<Icon aria-hidden="true" className="size-[18px]" />
					</span>
					<RowText line={line} name={label} />
				</Link>
			))}
			{!bannerShows && (
				<AgentOnboardingButton className={cn(CARD_ACTION, "cursor-pointer")} />
			)}
		</section>
	);
}
