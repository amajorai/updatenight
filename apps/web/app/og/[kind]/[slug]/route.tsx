import { notFound } from "next/navigation";
import { fetchOgEntry, renderOgImage } from "../../og-image";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// Re-render at most once a day so edited entries eventually refresh their card.
export const revalidate = 86_400;

/** URL kind segment to the API kind. `library` is a component library. */
const KINDS: Record<string, string> = {
	tool: "tool",
	skill: "skill",
	mcp: "mcp",
	library: "component-library",
};

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ kind: string; slug: string }> }
) {
	const { kind, slug } = await params;
	const apiKind = KINDS[kind];
	if (!apiKind) {
		notFound();
	}

	const entry = await fetchOgEntry(
		`/api/entries/${apiKind}/${encodeURIComponent(slug)}`
	);
	if (!entry) {
		notFound();
	}

	return renderOgImage({
		kind: apiKind,
		subtitle: entry.tagline,
		title: entry.name,
	});
}
