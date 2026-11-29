import type { Metadata } from "next";
import { ComponentLibraryGrid } from "@/src/components/component-gallery";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { ListShare } from "@/src/components/share/list-share";
import { fetchComponentLibraries } from "@/src/lib/component-library-data";

export const metadata: Metadata = {
	title: "Component libraries",
	description:
		"Explore component libraries in live, visual galleries. Open each component to preview it, save it, and visit its source.",
};

const TITLE = "Components";
const SUBTITLE =
	"Browse UI kits like folders. Open a library to see every component in one live gallery.";

export default async function ComponentLibrariesPage() {
	const libraries = await fetchComponentLibraries().catch(() => null);
	if (!libraries) {
		return <ListingError subtitle={SUBTITLE} title={TITLE} />;
	}

	return (
		<PageShell>
			<PageHeader className="mb-8" subtitle={SUBTITLE} title={TITLE} />
			<ComponentLibraryGrid libraries={libraries} />
			<ListShare path="/libraries" title="Component libraries" />
		</PageShell>
	);
}
