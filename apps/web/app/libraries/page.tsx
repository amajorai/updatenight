import type { Metadata } from "next";
import { ComponentLibraryGrid } from "@/src/components/component-gallery";
import { PageHeader } from "@/src/components/page-header";
import { fetchComponentLibraries } from "@/src/lib/component-library-data";

export const metadata: Metadata = {
	title: "Component Libraries — Update Night",
	description:
		"Explore component libraries in live, visual galleries. Open each component to preview it, save it, and visit its source.",
};

export default async function ComponentLibrariesPage() {
	const libraries = await fetchComponentLibraries();

	return (
		<main className="container mx-auto max-w-6xl px-4 py-8">
			<PageHeader
				className="mb-7 pt-2"
				subtitle="Browse UI kits like folders. Open a library to see every component in one live gallery."
				title="Component libraries"
			/>
			<ComponentLibraryGrid libraries={libraries} />
		</main>
	);
}
