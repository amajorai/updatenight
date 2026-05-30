import { ImageResponse } from "@takumi-rs/image-response";
import { notFound } from "next/navigation";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import { OgTemplate } from "../../og-template";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// Re-render at most once a day so edited entries eventually refresh their card.
export const revalidate = 86_400;

const SIZE = { width: 1200, height: 630 } as const;
const KINDS = new Set(["tool", "skill", "mcp"]);

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ kind: string; slug: string }> }
) {
	const { kind, slug } = await params;
	if (!KINDS.has(kind)) {
		notFound();
	}

	const entry = await fetchEntryDetail(kind as "tool" | "skill" | "mcp", slug);
	if (!entry) {
		notFound();
	}

	return new ImageResponse(
		<OgTemplate
			kind={entry.kind}
			subtitle={entry.tagline}
			title={entry.name}
		/>,
		{ ...SIZE, format: "webp" }
	);
}
