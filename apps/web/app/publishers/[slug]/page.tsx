import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { Check, Globe } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache, Fragment, Suspense } from "react";
import type { DiscoveryEntry } from "@/src/components/discovery";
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
import { publisherCountLabels, storyPages } from "@/src/lib/publisher-counts";
import { outboundRel } from "@/src/lib/seo/links";
import { listPageNumber, type SearchParams } from "@/src/lib/seo/metadata";
import { publisherMetadata } from "@/src/lib/seo/pages";
import { publisherJsonLd } from "@/src/lib/seo/structured-data";
import { serverFetch } from "@/src/lib/server-api";
import { NOT_FOUND_METADATA } from "@/src/lib/site";
import { BrandEntries } from "./brand-entries";
import { BrandStories } from "./brand-stories";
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
	website?: string;
}

const fetchPublisher = cache(async function fetchPublisher(slug: string) {
	try {
		const [brand, entries] = await Promise.all([
			serverFetch<ApiBrand>(`/api/brands/${slug}`),
			serverFetch<ApiEntry[]>(`/api/brands/${slug}/entries`),
		]);

		return {
			publisher: {
				_id: brand._id,
				name: brand.name,
				slug: brand.slug,
				logo: brand.logo,
				website: brand.website,
				description: brand.description,
				verified: brand.verified,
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
					sponsored: e.sponsored,
					featured: e.featured,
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

async function checkIsMember(orgId: string): Promise<boolean> {
	try {
		const requestHeaders = await headers();
		const cookie = requestHeaders.get("cookie") ?? "";
		// biome-ignore lint/suspicious/noExplicitAny: better-auth client org methods
		const result = await (authClient.organization as any).list({
			fetchOptions: { headers: { cookie } },
		});
		const orgs = (result?.data ?? []) as { id: string }[];
		return orgs.some((o) => o.id === orgId);
	} catch {
		return false;
	}
}

async function MemberDashboard({
	orgId,
	share,
}: {
	orgId: string;
	share: Parameters<typeof PublisherShare>[0];
}) {
	const isMember = await checkIsMember(orgId);
	return isMember ? (
		<>
			<PublisherDashboard orgId={orgId} />
			<PublisherShare {...share} />
		</>
	) : null;
}

export default async function PublisherPage({ params, searchParams }: Props) {
	const [{ slug }, query] = await Promise.all([params, searchParams]);
	const data = await fetchPublisher(slug);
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
				<div className="relative flex h-44 items-center justify-center overflow-hidden rounded-3xl bg-frame sm:h-60">
					{publisher.logo && (
						// biome-ignore lint/performance/noImgElement lint/correctness/useImageSize: decorative blurred banner from external logo URL
						<img
							alt=""
							aria-hidden="true"
							className="absolute inset-0 h-full w-full scale-150 object-cover opacity-30 blur-3xl saturate-150 dark:opacity-25"
							src={publisher.logo}
						/>
					)}
					<EntryLogoTile
						className="relative size-20 rounded-[22px] font-display text-4xl shadow-[0_1px_2px_rgb(0_0_0/0.08),0_12px_28px_-10px_rgb(0_0_0/0.35)] sm:size-24"
						logo={publisher.logo}
						name={publisher.name}
					/>
				</div>

				<header className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
					<div className="min-w-0">
						<h1 className="break-words font-display text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[60px]">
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
								<span className={`${TAG} h-6`}>
									<Check aria-hidden="true" className="size-3" />
									Verified
								</span>
							)}
						</p>
						{publisher.description && (
							<p className="mt-4 max-w-xl text-[16px] text-foreground/65 leading-relaxed">
								{publisher.description}
							</p>
						)}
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
