import { utilityPageMetadata } from "@/src/lib/seo/pages";

// The chat page is a client component, so its metadata lives here.
export const metadata = utilityPageMetadata(
	"AI chat",
	"/ai",
	"Ask about AI tools, agent skills, MCP servers and components in the Update Night catalog."
);

export default function AiLayout({ children }: { children: React.ReactNode }) {
	return children;
}
