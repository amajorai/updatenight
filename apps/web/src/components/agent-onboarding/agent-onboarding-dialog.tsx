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
	llmsTxtUrl,
	mcpUrl,
} from "@/src/lib/agent-onboarding";
import { OPEN_AGENT_ONBOARDING_EVENT } from "@/src/lib/agent-onboarding-events";
import { SITE_URL } from "@/src/lib/site";
import { AgentLogoRow } from "./agent-logo";
import { AgentSetupTabs } from "./agent-setup-tabs";
import { CopyBlock } from "./copy-block";

const MCP_URL = mcpUrl();
const PROMPT = agentPrompt(MCP_URL);
const LLMS_TXT_URL = llmsTxtUrl(SITE_URL);

/**
 * "Onboard your agent to Update Night": the hosted MCP server's address
 * first, then the setup for each client, a prompt to paste into any agent,
 * what the agent can then do, and the llms.txt for an agent without MCP.
 * Mounted once by the header; any button opens it with openAgentOnboarding().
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
					<h3 className={SECTION_TITLE}>MCP server URL</h3>
					<CopyBlock label="Copy MCP server URL" text={MCP_URL} />
					<p className="text-[13px] text-foreground/60 leading-5">
						Transport: streamable HTTP.
					</p>
				</section>

				<section className="grid min-w-0 gap-2">
					<h3 className={SECTION_TITLE}>Add it to your client</h3>
					<AgentSetupTabs url={MCP_URL} />
				</section>

				<section className="grid min-w-0 gap-2">
					<h3 className={SECTION_TITLE}>Or paste this into your agent</h3>
					<CopyBlock label="Copy prompt" mono={false} text={PROMPT} />
				</section>

				<section className="grid min-w-0 gap-2">
					<h3 className={SECTION_TITLE}>What your agent can do</h3>
					<ul className="grid list-disc gap-1 pl-5 text-[13.5px] text-foreground/70 leading-5">
						{AGENT_ABILITIES.map((ability) => (
							<li key={ability}>{ability}</li>
						))}
					</ul>
				</section>

				<section className="grid min-w-0 gap-2">
					<h3 className={SECTION_TITLE}>Without MCP</h3>
					<p className="text-[13px] text-foreground/60 leading-5">
						An agent that reads the web can start from our llms.txt, a map of
						the site in plain text.
					</p>
					<CopyBlock label="Copy llms.txt URL" text={LLMS_TXT_URL} />
				</section>
			</CredenzaContent>
		</Credenza>
	);
}
