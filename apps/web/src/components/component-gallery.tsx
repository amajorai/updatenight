import type {
	ComponentPreview as PreviewDefinition,
	PricingTier,
} from "@updatenight/types";
import type { ItemOrigin } from "@updatenight/types/origin";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Boxes, FolderOpen } from "lucide-react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { usableLibraryShots } from "@/src/components/library-shots";
import {
	type DiscoveryEntry,
	entryOwnLogo,
	type LibraryPreviewShot,
} from "@/src/lib/catalog-entry";
import { hasComponentPicture } from "@/src/lib/component-media";

/** Entry facts the API sends with every catalog row; shown as card badges. */
interface CardFacts {
	featured?: boolean;
	/** "curated" when a person picked it, "auto" when the automation found it. */
	origin?: ItemOrigin;
	pricing?: PricingTier | string;
	sharedAt?: string;
	sponsored?: boolean;
}

export interface ComponentLibraryCardData extends CardFacts {
	_id: string;
	categories: string[];
	componentCount: number;
	description?: string;
	/** The library's own logo. */
	logo?: string;
	name: string;
	ogImage?: string;
	/** Up to three photos of the library's components, from the list API. */
	previewShots?: LibraryPreviewShot[];
	slug: string;
	tagline: string;
}

export interface ComponentCardData extends CardFacts {
	_id: string;
	autoPlayPreview?: boolean;
	categories: string[];
	/** When the sync last saw the component appear or change (ISO date). */
	changedAt?: string;
	componentLibrarySlug: string;
	componentPreview?: PreviewDefinition;
	componentSlug: string;
	description?: string;
	docsUrl?: string;
	homepageUrl?: string;
	/** The component's own logo, or its library's. */
	logo?: string;
	name: string;
	ogImage?: string;
	repoUrl?: string;
	screenshots?: string[];
	tagline: string;
	tags?: string[];
}

const PRICING_TIERS = new Set<string>([
	"free",
	"freemium",
	"paid",
	"open-source",
	"unknown",
]);

function toPricing(value: CardFacts["pricing"]): PricingTier {
	return value && PRICING_TIERS.has(value) ? (value as PricingTier) : "unknown";
}

function libraryEntry(library: ComponentLibraryCardData): DiscoveryEntry {
	return {
		_id: library._id,
		categories: library.categories ?? [],
		featured: Boolean(library.featured),
		kind: "component-library",
		libraryShots: library.previewShots,
		name: library.name,
		ogImage: library.ogImage,
		logo: entryOwnLogo(library),
		origin: library.origin,
		pricing: toPricing(library.pricing),
		sharedAt: library.sharedAt,
		slug: library.slug,
		sponsored: Boolean(library.sponsored),
		tagline: library.tagline,
	};
}

function componentEntry(component: ComponentCardData): DiscoveryEntry {
	return {
		_id: component._id,
		categories: component.categories ?? [],
		changedAt: component.changedAt,
		componentLibrarySlug: component.componentLibrarySlug,
		componentPreview: component.componentPreview,
		componentSlug: component.componentSlug,
		featured: Boolean(component.featured),
		kind: "component",
		name: component.name,
		ogImage: component.ogImage,
		logo: entryOwnLogo(component),
		origin: component.origin,
		pricing: toPricing(component.pricing),
		screenshots: component.screenshots,
		sharedAt: component.sharedAt,
		slug: component.componentSlug,
		sponsored: Boolean(component.sponsored),
		tagline: component.tagline,
	};
}

const GRID =
	"grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";

export function ComponentLibraryGrid({
	libraries,
}: {
	libraries: ComponentLibraryCardData[];
}) {
	if (libraries.length === 0) {
		return (
			<EmptyState
				description="Libraries will appear here with their components, previews and source links."
				icon={<FolderOpen aria-hidden="true" className="size-5" />}
				title="No component libraries yet"
			/>
		);
	}

	// Libraries with photos of their components lead; the rest keep their order.
	const shown = libraries
		.map((library) => ({
			library,
			shots: usableLibraryShots(library.previewShots),
		}))
		.sort((a, b) => Number(b.shots.length > 0) - Number(a.shots.length > 0));

	return (
		<div className={GRID}>
			{shown.map(({ library }) => (
				<CatalogEntryCard
					badges={
						// A library whose components are not loaded yet shows no count.
						library.componentCount > 0 && (
							<span className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-background/90 px-2.5 font-medium text-[11.5px] text-foreground leading-none shadow-sm backdrop-blur">
								<Boxes aria-hidden="true" className="size-3" />
								{library.componentCount.toLocaleString("en-SG")}{" "}
								{library.componentCount === 1 ? "component" : "components"}
							</span>
						)
					}
					entry={libraryEntry(library)}
					headingLevel="h2"
					key={library._id}
				/>
			))}
		</div>
	);
}

/** The components in the order of their names, numbers by their value. */
function byName(components: ComponentCardData[]): ComponentCardData[] {
	return components.toSorted((a, b) =>
		a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" })
	);
}

export function ComponentMasonryGallery({
	components,
	order = "pictures",
	showChanged = false,
}: {
	components: ComponentCardData[];
	/**
	 * "pictures" leads with the pictured components, "name" is A to Z, and
	 * "given" keeps the order the components came in.
	 */
	order?: "pictures" | "name" | "given";
	/** Say on each card when the component last changed. */
	showChanged?: boolean;
}) {
	if (components.length === 0) {
		return (
			<EmptyState
				description="This library has no component pages with a preview yet."
				icon={<Boxes aria-hidden="true" className="size-5" />}
				title="No components in this library yet"
			/>
		);
	}

	let ordered = components;
	if (order === "name") {
		ordered = byName(components);
	} else if (order === "pictures") {
		// Components with a real picture lead; name-only cards follow.
		ordered = components.toSorted(
			(a, b) =>
				Number(hasComponentPicture(b.componentPreview, b.ogImage)) -
				Number(hasComponentPicture(a.componentPreview, a.ogImage))
		);
	}

	return (
		<div className={GRID}>
			{ordered.map((component) => (
				<CatalogEntryCard
					entry={componentEntry(component)}
					key={component._id}
					showChanged={showChanged}
				/>
			))}
		</div>
	);
}
