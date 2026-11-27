import type { Metadata } from "next";

// The chat page is a client component, so its metadata lives here.
export const metadata: Metadata = {
	title: "AI chat",
	description:
		"Ask about AI tools, agent skills, MCP servers and components in the Update Night catalog.",
};

export default function AiLayout({ children }: { children: React.ReactNode }) {
	return children;
}
