import type { FollowState } from "@updatenight/types";
import { Check, Globe, Settings } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache, Fragment, Suspense } from "react";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { FollowBar } from "@/src/components/follows/follow-bar";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { JsonLd } from "@/src/components/json-ld";
import { PageShell } from "@/src/components/page-shell";
import { OEmbedLink } from "@/src/components/share/oembed-link";
import { PageShare } from "@/src/components/share/page-share";
import { PublisherShare } from "@/src/components/share/publisher-share";
import { isNotFoundError } from "@/src/lib/api-error";
import { authClient } from "@/src/lib/auth-client";
import { entryGithub, entryMaker, entryOwnLogo } from "@/src/lib/catalog-entry";
import { followApiPath } from "@/src/lib/follows";
import { publisherCountLabels, storyPages } from "@/src/lib/publisher-counts";
import { outboundRel } from "@/src/lib/seo/links";
import { listPageNumber, type SearchParams } from "@/src/lib/seo/metadata";
import { publisherMetadata } from "@/src/lib/seo/pages";
import { publisherJsonLd } from "@/src/lib/seo/structured-data";
import { serverFetch } from "@/src/lib/server-api";
import { hasSessionCookie } from "@/src/lib/shell-viewer";
import { NOT_FOUND_METADATA } from "@/src/lib/site";
import { BrandEntries } from "./brand-entries";
import { BrandStories } from "./brand-stories";
import { LogoBanner, PublisherBanner } from "./publisher-banner";
import { PublisherDashboard } from "./publisher-dashboard";

const PROTOCOL_RE = /^https?:\/\//;

interface Props {
	params: Promise<{ slug: string }>;
	/** `page` is the page of the publisher's stories. */
	searchParams: Promise<SearchParams>;
}

interface ApiEntry {
	_id: string;
	categories: string[];
	featured: boolean;
	kind: "tool" | "skill" | "mcp";
	name: string;
	ogImage?: string;
	pricing: string;
	screenshots?: string[];
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface ApiBrand {
	_id: string;
	description?: string;
	entryCount?: number;
	logo?: string;
	name: string;
	/** Published news stories from this publisher as an outlet. */
	newsCount?: number;
	orgId?: string;
	slug: string;
	verified: boolean;
	/** The domain the team proved, when the badge came from it. */
	verifiedDomain?: string;
	website?: string;
}

const fetchPublisher = cache(async function fetchPublisher(slug: string) {
	try {
		const [brand, entries] = await Promise.all([
			serverFetch<ApiBrand>(`/api/brands/${slug}`),
			serverFetch<ApiEntry[]>(`/api/brands/${slug}/entries`),
		]);

		// Every entry here is this publisher's, so its cards carry the publisher
		// as maker. A gallery card's logo tile shows the maker's logo, and an
		// entry without one would otherwise fall back to a letter.
		const maker = entryMaker({ brand });

		return {
			publisher: {
				_id: brand._id,
				name: brand.name,
				slug: brand.slug,
				logo: brand.logo,
				website: brand.website,
				description: brand.description,
				verified: brand.verified,
				verifiedDomain: brand.verifiedDomain,
				orgId: brand.orgId,
			},
			stories: brand.newsCount ?? 0,
			entries: entries.map(
				(e): DiscoveryEntry => ({
					_id: e._id,
					kind: e.kind,
					slug: e.slug,
					name: e.name,
					tagline: e.tagline,
					pricing: e.pricing as DiscoveryEntry["pricing"],
					categories: e.categories,
					ogImage: e.ogImage,
					logo: entryOwnLogo(e),
					github: entryGithub(e),
					sponsored: e.sponsored,
					featured: e.featured,
					brand: maker,
				})
			),
		};
	} catch (error) {
		// Only a 404 is a missing publisher; other failures reach the error state.
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
});

export async function generateMetadata({
	params,
	searchParams,
}: Props): Promise<Metadata> {
	const [{ slug }, query] = await Promise.all([params, searchParams]);
	const data = await fetchPublisher(slug);
	if (!data) {
		return NOT_FOUND_METADATA;
	}
	return publisherMetadata(data.publisher, {
		entries: data.entries.length,
		page: listPageNumber(query),
		pages: storyPages(data.stories),
		stories: data.stories,
	});
}

/**
 * The signed-in user's team that runs this publisher, or null. The publisher
 * and its organization are one publisher: the organization is its team. One
 * lookup per render serves both the Manage link and the member dashboard.
 */
const memberTeam = cache(async function memberTeam(
	orgId: string
): Promise<{ id: string; slug: string } | null> {
	try {
		const requestHeaders = await headers();
		const cookie = requestHeaders.get("cookie") ?? "";
		// biome-ignore lint/suspicious/noExplicitAny: better-auth client org methods
		const result = await (authClient.organization as any).list({
			fetchOptions: { headers: { cookie } },
		});
		const orgs = (result?.data ?? []) as { id: string; slug: string }[];
		return orgs.find((o) => o.id === orgId) ?? null;
	} catch {
		return null;
	}
});

/** "Manage" in the publisher's header, for its team only. */
async function ManageLink({ orgId }: { orgId: string }) {
	const team = await memberTeam(orgId);
	return team ? (
		<a
			className={SECONDARY_ACTION}
			href={`/org/${encodeURIComponent(team.slug)}`}
		>
			<Settings aria-hidden="true" className="size-4" />
			Manage
		</a>
	) : null;
}

/** The publisher's follower count, null when it could not load. */
async function getFollows(slug: string): Promise<FollowState | null> {
	try {
		return await serverFetch<FollowState>(followApiPath("publisher", slug));
	} catch {
		return null;
	}
}

async function MemberDashboard({
	orgId,
	share,
}: {
	orgId: string;
	share: Parameters<typeof PublisherShare>[0];
}) {
	const isMember = !!(await memberTeam(orgId));
	return isMember ? (
		<>
			<PublisherDashboard orgId={orgId} />
			<PublisherShare {...share} />
		</>
	) : null;
}

export default async function PublisherPage({ params, searchParams }: Props) {
	const [{ slug }, query] = await Promise.all([params, searchParams]);
	const [data, follows, signedInHint] = await Promise.all([
		fetchPublisher(slug),
		getFollows(slug),
		hasSessionCookie(),
	]);
	if (!data) {
		notFound();
	}

	const { publisher, entries, stories } = data;
	const isClaimed = !!publisher.orgId;
	// An outlet with stories and no entries shows only its stories, not
	// "No published entries yet".
	const showEntries = entries.length > 0 || stories === 0;

	let websiteHref: string | null = null;
	if (publisher.website) {
		websiteHref = publisher.website.startsWith("http")
			? publisher.website
			: `https://${publisher.website}`;
	}

	return (
		<div>
			<JsonLd data={publisherJsonLd(publisher)} />
			<PageShell className="pb-0 sm:px-8">
				<Suspense fallback={<LogoBanner publisher={publisher} />}>
					<PublisherBanner
						entryPictures={entries.flatMap((e) =>
							e.ogImage ? [e.ogImage] : []
						)}
						publisher={publisher}
						stories={stories}
					/>
				</Suspense>

				<header className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
					<div className="min-w-0">
						<h1 className="break-words font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[60px]">
							{publisher.name}
						</h1>
						<p className="mt-3 flex flex-wrap items-center gap-2 text-[14px] text-foreground/45">
							<span>@{publisher.slug}</span>
							{publisherCountLabels(entries.length, stories).map((label) => (
								<Fragment key={label}>
									<span aria-hidden="true">·</span>
									<span>{label}</span>
								</Fragment>
							))}
							{publisher.verified && (
								<span
									className={`${TAG} h-6`}
									data-testid="publisher-verified"
									title={
										publisher.verifiedDomain
											? `This team proved it runs ${publisher.verifiedDomain}`
											: undefined
									}
								>
									<Check aria-hidden="true" className="size-3" />
									{publisher.verifiedDomain
										? `Verified · ${publisher.verifiedDomain}`
										: "Verified"}
								</span>
							)}
						</p>
						{publisher.description && (
							<p className="mt-4 max-w-xl text-[16px] text-foreground/65 leading-relaxed">
								{publisher.description}
							</p>
						)}
						<FollowBar
							className="mt-5"
							initial={follows}
							kind="publisher"
							signedInHint={signedInHint}
							targetKey={publisher.slug}
						/>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						{websiteHref && (
							<a
								className={SECONDARY_ACTION}
								href={websiteHref}
								rel={outboundRel()}
								target="_blank"
							>
								<Globe aria-hidden="true" className="size-4" />
								{publisher.website?.replace(PROTOCOL_RE, "")}
							</a>
						)}
						{!isClaimed && (
							<a
								className={PRIMARY_ACTION}
								href={`/publishers/${publisher.slug}/claim`}
							>
								Claim this publisher
							</a>
						)}
						{publisher.orgId && (
							<Suspense fallback={null}>
								<ManageLink orgId={publisher.orgId} />
							</Suspense>
						)}
						<PageShare
							count={{ kind: "publisher", slug: publisher.slug }}
							kind="publisher"
							path={`/publishers/${publisher.slug}`}
							title={publisher.name}
							triggerClassName="h-10"
						/>
					</div>
				</header>
			</PageShell>

			{showEntries && (
				<div className="mt-4">
					<BrandEntries entries={entries} />
				</div>
			)}
			<div className={showEntries ? undefined : "mt-8"}>
				<BrandStories
					count={stories}
					page={listPageNumber(query)}
					slug={publisher.slug}
				/>
			</div>
			<OEmbedLink
				kind="publisher"
				slug={publisher.slug}
				title={publisher.name}
			/>

			{publisher.orgId && (
				// The member check is a second request; it streams in after the
				// page so a missing publisher still answers with a real 404.
				<Suspense fallback={null}>
					<MemberDashboard
						orgId={publisher.orgId}
						share={{
							description: publisher.description,
							entries,
							logo: publisher.logo,
							name: publisher.name,
							slug: publisher.slug,
						}}
					/>
				</Suspense>
			)}
		</div>
	);
}
