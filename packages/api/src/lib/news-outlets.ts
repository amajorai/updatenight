import type { NewsOutlet } from "@updatenight/types/news";
import type { ItemOrigin } from "@updatenight/types/origin";
import { withOrigin } from "./item-origin.ts";
import { brandFinder, brandsOfRows } from "./row-brands.ts";

/** What a story shows of its outlet: the fields of NewsOutlet. */
export const OUTLET_FIELDS = "name slug logo";

/** A publisher as the outlet lookup reads it. */
export interface OutletBrandRow {
	_id: unknown;
	logo?: string | null;
	name: string;
	slug: string;
}

/** A stored story: `brandId` names the publisher profile of its outlet. */
interface LinkedStory {
	brandId?: unknown;
}

/**
 * A story as the public lists answer it: the outlet, never its reference,
 * and its `origin` in place of the internal `source`.
 */
export type StoryWithOutlet<Story> = Omit<Story, "brandId" | "source"> & {
	origin?: ItemOrigin;
	outlet?: NewsOutlet;
};

function toOutlet(brand: OutletBrandRow): NewsOutlet {
	return {
		slug: brand.slug,
		name: brand.name,
		...(brand.logo ? { logo: brand.logo } : {}),
	};
}

/**
 * Gives each story the profile of its outlet from `brands` and drops the
 * reference, which is never sent. A story without an outlet, or whose
 * publisher is gone, is answered without one.
 */
export function withOutletsFrom<Story extends LinkedStory>(
	stories: readonly Story[],
	brands: readonly OutletBrandRow[]
): StoryWithOutlet<Story>[] {
	const outletOf = brandFinder(brands, toOutlet);
	return stories.map(({ brandId, ...stored }) => {
		const story = withOrigin(stored) as StoryWithOutlet<Story>;
		const outlet = outletOf(brandId);
		return outlet ? { ...story, outlet } : story;
	});
}

/**
 * The stories of one page with their outlets: one publisher query for the
 * whole page, and none when no story on it has an outlet.
 */
export async function withOutlets<Story extends LinkedStory>(
	stories: readonly Story[]
): Promise<StoryWithOutlet<Story>[]> {
	return withOutletsFrom(
		stories,
		await brandsOfRows<OutletBrandRow>(stories, OUTLET_FIELDS)
	);
}
