import { notFound } from "next/navigation";
import { fetchOgEntry, renderEntryImage } from "../../../og-image";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// Re-render at most once a day so edited entries eventually refresh their card.
export const revalidate = 86_400;

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ slug: string; componentSlug: string }> }
) {
	const { slug, componentSlug } = await params;
	const entry = await fetchOgEntry(
		`/api/entries/component/${encodeURIComponent(slug)}/${encodeURIComponent(componentSlug)}`
	);
	if (!entry) {
		notFound();
	}

	return renderEntryImage(entry, {
		kind: "component",
		seed: `${slug}/${componentSlug}`,
	});
}
