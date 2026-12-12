import type { StackDirectory } from "@updatenight/types/stack";
import { ArrowRight, Layers } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { RailNote } from "@/src/components/community/rail-note";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { StackCard } from "@/src/components/stacks/stack-card";
import { COMMUNITY_INDEXABLE } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	// Listed in the sitemap and indexed once COMMUNITY_INDEXABLE is on.
	robots: COMMUNITY_INDEXABLE ? undefined : NO_INDEX,
	title: "Stacks",
	description:
		"The tools well-known builders use, and the stacks Update Night members share.",
};

const CARD_GRID = "grid gap-4 sm:grid-cols-2";

/** A page cursor from the address, only when it is a real time. */
function cursorFrom(value: string | string[] | undefined): string | undefined {
	if (typeof value !== "string") {
		return;
	}
	const time = new Date(value);
	return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}

async function getDirectory(before?: string): Promise<StackDirectory> {
	const query = before ? `?before=${encodeURIComponent(before)}` : "";
	try {
		return await serverFetch<StackDirectory>(`/api/stacks${query}`);
	} catch {
		return { community: [], known: [] };
	}
}

function StacksRail() {
	return (
		<div className="space-y-4">
			<RailNote href="/cart" linkLabel="Open my Stack" title="Share yours">
				Pick tools into your Stack, then share it and list it here.
			</RailNote>
			<RailNote
				href="/directory"
				linkLabel="Browse the directory"
				title="Find more tools"
			>
				Every tool, skill and MCP server in one place.
			</RailNote>
		</div>
	);
}

export default async function StacksPage({
	searchParams,
}: {
	searchParams: Promise<{ before?: string | string[] }>;
}) {
	const before = cursorFrom((await searchParams).before);
	const { community, known, nextBefore } = await getDirectory(before);

	return (
		<NetworkLayout active="stacks" rightRail={<StacksRail />}>
			<PageHeader
				actions={
					<Link className={PRIMARY_ACTION} href="/cart">
						Share your stack
					</Link>
				}
				subtitle="What well-known builders use, and the stacks people here share. Add a whole stack to yours in one go."
				title="Stacks"
			/>

			{known.length > 0 && (
				<section aria-labelledby="known-stacks" className="mt-10">
					<h2 className={SECTION_TITLE} id="known-stacks">
						Known builders
					</h2>
					<p className="mt-1 text-[13px] text-foreground/55">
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
							actionHref="/cart"
							actionLabel="Share your stack"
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
		</NetworkLayout>
	);
}
