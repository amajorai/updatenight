import { buttonVariants } from "@updatenight/ui/components/button";
import { Check, Globe } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { JsonLd } from "@/src/components/json-ld";
import { OEmbedLink } from "@/src/components/share/oembed-link";
import { PageShare } from "@/src/components/share/page-share";
import { PublisherShare } from "@/src/components/share/publisher-share";
import { isNotFoundError } from "@/src/lib/api-error";
import { authClient } from "@/src/lib/auth-client";
import { outboundRel } from "@/src/lib/seo/links";
import { publisherMetadata } from "@/src/lib/seo/pages";
import { publisherJsonLd } from "@/src/lib/seo/structured-data";
import { serverFetch } from "@/src/lib/server-api";
import { NOT_FOUND_METADATA } from "@/src/lib/site";
import { BrandEntries } from "./brand-entries";
import { PublisherDashboard } from "./publisher-dashboard";

const PROTOCOL_RE = /^https?:\/\//;

interface Props {
	params: Promise<{ slug: string }>;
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

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { slug } = await params;
	const data = await fetchPublisher(slug);
	if (!data) {
		return NOT_FOUND_METADATA;
	}
	return publisherMetadata(data.publisher, data.entries.length);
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

export default async function PublisherPage({ params }: Props) {
	const { slug } = await params;
	const data = await fetchPublisher(slug);
	if (!data) {
		notFound();
	}

	const { publisher, entries } = data;
	const isClaimed = !!publisher.orgId;

	let websiteHref: string | null = null;
	if (publisher.website) {
		websiteHref = publisher.website.startsWith("http")
			? publisher.website
			: `https://${publisher.website}`;
	}

	return (
		<div className="min-h-screen bg-background">
			<JsonLd data={publisherJsonLd(publisher)} />
			{/* Banner */}
			<div className="px-4 pt-6 sm:px-6">
				<div className="relative h-52 w-full overflow-hidden rounded-2xl bg-muted sm:h-64">
					{publisher.logo && (
						// biome-ignore lint/performance/noImgElement lint/correctness/useImageSize: decorative blurred banner from external logo URL
						<img
							alt=""
							aria-hidden="true"
							className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl saturate-150"
							src={publisher.logo}
						/>
					)}
					<div className="absolute inset-0 bg-gradient-to-br from-foreground/8 via-foreground/3 to-transparent" />
				</div>
			</div>

			<div className="mx-auto max-w-3xl">
				<div className="relative px-4">
					<div className="flex items-end justify-between">
						<div className="-mt-14 flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted ring-4 ring-background sm:-mt-16 sm:h-24 sm:w-24">
							{publisher.logo ? (
								// biome-ignore lint/performance/noImgElement lint/correctness/useImageSize: avatar from external logo URL, size set via className
								<img
									alt={publisher.name}
									className="h-full w-full object-cover"
									src={publisher.logo}
								/>
							) : (
								<span className="font-bold text-3xl text-foreground/30">
									{publisher.name[0]}
								</span>
							)}
						</div>
						{!isClaimed && (
							<div className="mt-3">
								<a
									className={buttonVariants({
										variant: "default",
										size: "sm",
									})}
									href={`/publishers/${publisher.slug}/claim`}
								>
									Claim this publisher
								</a>
							</div>
						)}
					</div>

					<div className="mt-3">
						<div className="flex items-center gap-2">
							<h1 className="font-extrabold text-foreground text-xl leading-tight">
								{publisher.name}
							</h1>
							{publisher.verified && (
								<span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary text-xs">
									<Check className="size-3" />
									Verified
								</span>
							)}
						</div>
						<p className="text-foreground/40 text-sm">@{publisher.slug}</p>
					</div>

					{publisher.description && (
						<p className="mt-3 text-[15px] text-foreground/80 leading-normal">
							{publisher.description}
						</p>
					)}

					{websiteHref && (
						<div className="mt-3 flex items-center gap-1.5 text-foreground/45 text-sm">
							<Globe className="size-4" />
							<a
								className="transition-colors hover:text-primary hover:underline"
								href={websiteHref}
								rel={outboundRel()}
								target="_blank"
							>
								{publisher.website?.replace(PROTOCOL_RE, "")}
							</a>
						</div>
					)}

					<div className="mt-4 flex items-center gap-5">
						<div className="flex items-baseline gap-1">
							<span className="font-bold text-[15px] text-foreground">
								{entries.length}
							</span>
							<span className="text-[13px] text-foreground/45">
								{entries.length === 1 ? "Entry" : "Entries"}
							</span>
						</div>
						<PageShare
							className="ml-auto"
							count={{ kind: "publisher", slug: publisher.slug }}
							kind="publisher"
							path={`/publishers/${publisher.slug}`}
							title={publisher.name}
						/>
					</div>
				</div>

				<div className="mt-4 flex border-foreground/10 border-b px-4">
					<div className="relative flex-1 pb-3 text-center font-semibold text-[15px] text-foreground">
						Entries
						<span className="absolute inset-x-0 bottom-0 mx-auto h-1 w-16 rounded-full bg-primary" />
					</div>
				</div>
			</div>

			<div className="py-4">
				<BrandEntries entries={entries} />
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
