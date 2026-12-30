import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { ComponentMasonryGallery } from "@/src/components/component-gallery";
import { DirectorySortMenu } from "@/src/components/directory/directory-sort-menu";
import {
	ENTRY_SAVE,
	ENTRY_SHARE,
	EntryHeader,
} from "@/src/components/entry-page/entry-header";
import { JsonLd } from "@/src/components/json-ld";
import { PageShell } from "@/src/components/page-shell";
import { SavePopover } from "@/src/components/save-popover";
import { EntrySecurity } from "@/src/components/security/entry-security";
import { ListingShareExtras } from "@/src/components/share/listing-share-extras";
import { PageShare } from "@/src/components/share/page-share";
import { entryOwnLogo } from "@/src/lib/catalog-entry";
import {
	fetchComponentLibrary,
	fetchComponentsForLibrary,
	mapComponentRecord,
} from "@/src/lib/component-library-data";
import { breadcrumbJsonLd, entryJsonLd } from "@/src/lib/json-ld";
import { kindListingPath } from "@/src/lib/kind-path";
import {
	LIBRARY_SORT_LABELS,
	LIBRARY_SORTS,
	librarySortHref,
	parseLibrarySort,
} from "@/src/lib/library-sort";
import { outboundRel } from "@/src/lib/seo/links";
import { entryShareSubject } from "@/src/lib/share/subjects";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}): Promise<Metadata> {
	const { slug } = await params;
	const library = await fetchComponentLibrary(slug);
	if (!library) {
		return NOT_FOUND_METADATA;
	}

	const image = `/og/library/${encodeURIComponent(library.slug)}`;
	return {
		title: `${library.name} components`,
		description: library.tagline,
		alternates: { canonical: `/libraries/${encodeURIComponent(library.slug)}` },
		openGraph: {
			type: "website",
			title: `${library.name} components`,
			description: library.tagline,
			url: `/libraries/${encodeURIComponent(library.slug)}`,
			images: [{ url: image, width: 1200, height: 630, alt: library.name }],
		},
		twitter: {
			card: "summary_large_image",
			title: `${library.name} components`,
			description: library.tagline,
			images: [image],
		},
	};
}

export default async function ComponentLibraryPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const [{ slug }, query] = await Promise.all([params, searchParams]);
	const sort = parseLibrarySort(
		Array.isArray(query.sort) ? query.sort[0] : query.sort
	);
	const [library, componentRecords] = await Promise.all([
		fetchComponentLibrary(slug),
		fetchComponentsForLibrary(slug, sort === "updated" ? "updated" : "newest"),
	]);

	if (!library) {
		notFound();
	}

	const components = componentRecords.map((entry) =>
		mapComponentRecord(entry, library.slug)
	);

	const path = `/libraries/${encodeURIComponent(library.slug)}`;

	return (
		<PageShell>
			<JsonLd
				data={[
					entryJsonLd({
						type: "SoftwareSourceCode",
						name: library.name,
						description: library.tagline,
						path,
						image: `/og/library/${encodeURIComponent(library.slug)}`,
						codeRepository: library.repoUrl,
					}),
					breadcrumbJsonLd([
						{ name: "Home", path: "/" },
						{
							name: "Components",
							path: kindListingPath("component-library"),
						},
						{ name: library.name, path },
					]),
				]}
			/>
			<EntryHeader
				actions={[
					{
						id: "save",
						pin: true,
						node: (
							<SavePopover
								className={ENTRY_SAVE}
								entryId={library._id}
								name={library.name}
								size="md"
							/>
						),
					},
					{
						id: "share",
						label: "Share",
						node: (
							<PageShare
								count={{ kind: "library", slug: library.slug }}
								kind="library"
								learnEntryId={String(library._id)}
								path={path}
								studio={entryShareSubject("library", library)}
								tagline={library.tagline}
								title={library.name}
								triggerClassName={ENTRY_SHARE}
							/>
						),
					},
				]}
				crumbs={[
					{ href: kindListingPath("component-library"), label: "Components" },
				]}
				docsUrl={library.docsUrl}
				entryLogo={entryOwnLogo(library)}
				homepageUrl={library.homepageUrl}
				imageSrc={library.ogImage}
				linkRel={outboundRel()}
				name={library.name}
				repoUrl={library.repoUrl}
				tagline={library.tagline}
			/>

			{(library.description || library.tags.length > 0) && (
				<section className="mb-12 max-w-[680px]">
					{library.description && (
						<p className="text-[15.5px] text-foreground/70 leading-[1.7]">
							{library.description}
						</p>
					)}
					{library.tags.length > 0 && (
						<div className="mt-5 flex flex-wrap gap-1.5">
							{library.tags.slice(0, 8).map((tag) => (
								<span
									className="inline-flex h-8 items-center rounded-full bg-frame px-3 text-[13px] text-foreground/70"
									key={tag}
								>
									{tag}
								</span>
							))}
						</div>
					)}
				</section>
			)}

			<EntrySecurity
				className="mb-12 max-w-[680px]"
				kind="component-library"
				slug={library.slug}
			/>

			<div className="mb-5 flex items-center gap-2">
				<h2 className="font-medium text-[15px] text-foreground tracking-[-0.01em]">
					Components
				</h2>
				{components.length > 0 && (
					<span className="text-[15px] text-foreground/60 tabular-nums">
						{components.length.toLocaleString("en-SG")}
					</span>
				)}
				{/* One component has no order to choose. */}
				{components.length > 1 && (
					<DirectorySortMenu
						className="ml-auto"
						options={LIBRARY_SORTS.map((value) => ({
							value,
							label: LIBRARY_SORT_LABELS[value],
							href: librarySortHref(library.slug, value),
						}))}
						sort={sort}
					/>
				)}
			</div>
			<ComponentMasonryGallery
				components={components}
				// The list API answers newest first and last changed first itself.
				order={sort === "pictures" || sort === "name" ? sort : "given"}
				showChanged={sort === "updated"}
			/>
			<ItemReplies
				className="mt-14"
				id={String(library._id)}
				itemType="entry"
				label={library.name}
			/>
			<ListingShareExtras
				className="mt-10 border-border/60 border-t pt-6"
				kind="library"
				name={library.name}
				slug={library.slug}
				tagline={library.tagline}
			/>
		</PageShell>
	);
}
