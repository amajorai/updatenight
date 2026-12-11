"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { useEffect, useState } from "react";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import {
	AGENT_ABILITIES,
	agentPrompt,
	mcpUrl,
} from "@/src/lib/agent-onboarding";
import { OPEN_AGENT_ONBOARDING_EVENT } from "@/src/lib/agent-onboarding-events";
import { AgentLogoRow } from "./agent-logo";
import { AgentSetupTabs } from "./agent-setup-tabs";
import { CopyBlock } from "./copy-block";

const MCP_URL = mcpUrl();
const PROMPT = agentPrompt(MCP_URL);

/**
 * "Onboard your agent to Update Night": a prompt to paste into any agent, the
 * setup for each client, and what the agent can then do. Mounted once by the
 * header; any button opens it with openAgentOnboarding().
 */
export function AgentOnboardingDialog() {
	const [open, setOpen] = useState(false);

	useEffect(() => {
		const show = () => setOpen(true);
		window.addEventListener(OPEN_AGENT_ONBOARDING_EVENT, show);
		return () => window.removeEventListener(OPEN_AGENT_ONBOARDING_EVENT, show);
	}, []);

	return (
		<Credenza onOpenChange={setOpen} open={open}>
			{/* One column that never grows past the dialog: the row of client tabs
			    scrolls inside itself instead of widening the dialog sideways. */}
			<CredenzaContent className="max-h-[calc(100svh-2rem)] grid-cols-[minmax(0,1fr)] gap-5 overflow-y-auto overflow-x-hidden sm:max-w-xl">
				<CredenzaHeader>
					<AgentLogoRow
						className="mb-2"
						clients={["claude-code", "codex", "cursor", "gemini", "windsurf"]}
						ring="ring-popover"
					/>
					<CredenzaTitle className="pr-10 text-[20px] tracking-[-0.015em]">
						Onboard your agent to Update Night
					</CredenzaTitle>
					<CredenzaDescription>
						Give Claude, Codex, Cursor or any AI agent the Update Night catalog
						and news through our hosted MCP server. It is read only and needs no
						key.
					</CredenzaDescription>
				</CredenzaHeader>

				<section className="grid min-w-0 gap-2">
					<h3 className={SECTION_TITLE}>Paste this into your agent</h3>
					<CopyBlock label="Copy prompt" mono={false} text={PROMPT} />
				</section>

				<section className="grid min-w-0 gap-2">
					<h3 className={SECTION_TITLE}>Or add it yourself</h3>
					<AgentSetupTabs url={MCP_URL} />
				</section>

				<section className="grid min-w-0 gap-2">
					<h3 className={SECTION_TITLE}>What your agent can do</h3>
					<ul className="grid list-disc gap-1 pl-5 text-[13.5px] text-foreground/70 leading-5">
						{AGENT_ABILITIES.map((ability) => (
							<li key={ability}>{ability}</li>
						))}
					</ul>
				</section>
			</CredenzaContent>
		</Credenza>
	);
}
