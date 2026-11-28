import { ImageResponse } from "@takumi-rs/image-response";
import { OgTemplate } from "./og-template";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// The default site card never changes, so cache it indefinitely.
export const revalidate = false;

const SIZE = { width: 1200, height: 630 } as const;

export function GET() {
	return new ImageResponse(
		<OgTemplate
			subtitle="Discover, save, and track AI tools, agent skills, and MCP servers."
			title="The AI development directory"
		/>,
		{ ...SIZE, format: "webp" }
	);
}
