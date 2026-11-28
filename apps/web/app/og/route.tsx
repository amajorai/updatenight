import { renderOgImage } from "./og-image";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// The default site card never changes, so cache it indefinitely.
export const revalidate = false;

export function GET() {
	return renderOgImage({
		subtitle:
			"Discover, save, and track AI tools, agent skills, MCP servers and components.",
		title: "The AI development directory",
	});
}
