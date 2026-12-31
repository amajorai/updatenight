import type { StackDirectory } from "@updatenight/types/stack";
import { ArrowRight, Layers } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { ErrorState } from "@/src/components/error-state";
import {
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { StackCard } from "@/src/components/stacks/stack-card";
import { StacksHeader } from "@/src/components/stacks/stacks-header";
import { StacksRail } from "@/src/components/stacks/stacks-rail";
import { sectionRobots } from "@/src/lib/community-sections-data";
import { communityListMetadata } from "@/src/lib/seo/community-metadata";
import type { ListMetadataInput, SearchParams } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import { YOUR_STACK_PATH } from "@/src/lib/stack-redirects";

const LIST = {
	path: "/stacks",
	title: "Stacks",
	description:
		"The tools well-known builders use, and the stacks Update Night members share.",
} satisfies ListMetadataInput;

// Indexed and listed in the sitemap once the section has 3 or more real
// entries (src/lib/community-sections.ts).
export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
	return communityListMetadata(
		LIST,
		await searchParams,
		await sectionRobots("stacks")
	);
}

// One column on phones that never grows past the screen, two from 640px.
const CARD_GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2";

const NO_STACKS: StackDirectory = { community: [], known: [] };

/** A page cursor from the address, only when it is a real time. */
function cursorFrom(value: string | string[] | undefined): string | undefined {
	if (typeof value !== "string") {
		return;
	}
	const time = new Date(value);
	return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}

/** The stacks, or null when the API could not answer. */
async function getDirectory(before?: string): Promise<StackDirectory | null> {
	const query = before ? `?before=${encodeURIComponent(before)}` : "";
	try {
		return await serverFetch<StackDirectory>(`/api/stacks${query}`);
	} catch {
		return null;
	}
}

export default async function StacksPage({
	searchParams,
}: {
	searchParams: Promise<{ before?: string | string[] }>;
}) {
	const before = cursorFrom((await searchParams).before);
	const directory = await getDirectory(before);
	const { community, known, nextBefore } = directory ?? NO_STACKS;
	// No empty panel under the known stacks: the community part shows once
	// somebody lists a stack (or as the empty state when there is nothing).
	const showCommunity =
		directory !== null &&
		(community.length > 0 || Boolean(before) || known.length === 0);

	return (
		<NetworkLayout active="stacks" rightRail={<StacksRail />}>
			<StacksHeader
				current="all"
				subtitle="What well-known builders use, and the stacks people here share. Add a whole stack to yours in one go."
			/>

			{directory === null && (
				<div className="mt-10">
					<ErrorState
						description="We could not load the stacks right now. Try again in a moment."
						title="The stacks did not load"
					/>
				</div>
			)}

			{known.length > 0 && (
				<section aria-labelledby="known-stacks" className="mt-10">
					<h2 className={SECTION_TITLE} id="known-stacks">
						Known builders
					</h2>
					<p className="mt-1 text-[13px] text-foreground/60">
						Gathered from their own videos, posts, talks and setup pages. Each
						stack links its sources.
					</p>
					<div className={`mt-4 ${CARD_GRID}`}>
						{known.map((stack) => (
							<StackCard key={stack.id} stack={stack} />
						))}
					</div>
				</section>
			)}

			{showCommunity && (
				<section aria-labelledby="community-stacks" className="mt-12">
					<h2 className={SECTION_TITLE} id="community-stacks">
						{before ? "Older stacks" : "From the community"}
					</h2>
					{community.length > 0 ? (
						<div className={`mt-4 ${CARD_GRID}`}>
							{community.map((stack) => (
								<StackCard key={stack.id} stack={stack} />
							))}
						</div>
					) : (
						<div className="mt-4">
							<EmptyState
								actionHref={YOUR_STACK_PATH}
								actionLabel="Build your stack"
								description="Shared stacks you choose to list show up here."
								icon={Layers}
								title={before ? "No older stacks" : "No shared stacks yet"}
							/>
						</div>
					)}
					{(nextBefore || before) && (
						<nav
							aria-label="More stacks"
							className="mt-8 flex flex-wrap items-center gap-2"
						>
							{before && (
								<Link className={SECONDARY_ACTION} href="/stacks">
									Newest stacks
								</Link>
							)}
							{nextBefore && (
								<Link
									className={SECONDARY_ACTION}
									href={`/stacks?before=${encodeURIComponent(nextBefore)}`}
								>
									Older stacks
									<ArrowRight aria-hidden="true" className="size-4" />
								</Link>
							)}
						</nav>
					)}
				</section>
			)}
		</NetworkLayout>
	);
}
