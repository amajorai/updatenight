"use client";

import { Tabs, TabsList, TabsTrigger } from "@updatenight/ui/components/tabs";
import { useState } from "react";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { TabPanels } from "@/src/components/motion/tab-panels";
import { AGENT_CLIENTS, agentSetup } from "@/src/lib/agent-onboarding";
import { AgentLogo } from "./agent-logo";
import { CopyBlock } from "./copy-block";

/**
 * One tab per agent client, each with the client's mark and its setup in that
 * client's format. The row of tabs scrolls inside itself on a narrow screen,
 * so it never widens the dialog.
 */
export function AgentSetupTabs({ url }: { url: string }) {
	const [chosen, setChosen] = useState<string>(AGENT_CLIENTS[0]);
	const setups = AGENT_CLIENTS.map((client) => ({
		client,
		...agentSetup(client, url),
	}));
	return (
		<Tabs
			className="min-w-0"
			data-swipe-tabs=""
			onValueChange={(value) => setChosen(String(value))}
			value={chosen}
		>
			<TabsList className="w-full min-w-0 max-w-full justify-start overflow-x-auto [scrollbar-width:none]">
				{setups.map((setup) => (
					<TabsTrigger
						className="flex-none gap-1.5"
						key={setup.client}
						value={setup.client}
					>
						<AgentLogo client={setup.client} />
						{setup.label}
					</TabsTrigger>
				))}
			</TabsList>
			<TabPanels
				className="grid min-w-0 gap-2 pt-1"
				name="agent-setup"
				panels={setups.map((setup) => ({
					content: (
						<>
							{setup.install && (
								<a
									className={`${PRIMARY_ACTION} w-fit`}
									href={setup.install.href}
								>
									{setup.install.label}
								</a>
							)}
							<p className="text-[13px] text-foreground/60 leading-5">
								{setup.where}
							</p>
							<CopyBlock
								label={`Copy ${setup.label} setup`}
								text={setup.text}
							/>
						</>
					),
					value: setup.client,
				}))}
				value={chosen}
			/>
		</Tabs>
	);
}
