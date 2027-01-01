import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { FollowBar } from "@/src/components/follows/follow-bar";
import { CategoryLandingView } from "@/src/components/seo/landing-pages";
import { categoryLandingMetadata } from "@/src/lib/seo/landings";
import { fetchCategoryLanding } from "@/src/lib/seo/landings-data";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface Props {
	params: Promise<{ category: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const data = await fetchCategoryLanding("tool", (await params).category);
	return data ? categoryLandingMetadata(data) : NOT_FOUND_METADATA;
}

export default async function ToolCategoryPage({ params }: Props) {
	const { category } = await params;
	const data = await fetchCategoryLanding("tool", category);
	if (!data) {
		notFound();
	}
	// One URL per category: other spellings of the slug move to it.
	if (category !== data.category.slug) {
		permanentRedirect(`/tools/category/${data.category.slug}`);
	}
	return (
		<CategoryLandingView
			data={data}
			follow={
				<FollowBar
					initial={null}
					key={category}
					kind="category"
					signedInHint
					targetKey={category}
				/>
			}
		/>
	);
}
