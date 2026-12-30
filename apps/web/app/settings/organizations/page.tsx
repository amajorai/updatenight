import { Card, CardContent } from "@updatenight/ui/components/card";
import { EmptyState } from "@updatenight/ui/components/empty";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { cn } from "@updatenight/ui/lib/utils";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ErrorState } from "@/src/components/error-state";
import {
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import OrgSwitcher from "@/src/components/org-switcher";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { getServerSession } from "@/src/lib/auth-server";
import { placeName } from "@/src/lib/names";
import {
	fetchOrgPublishersAction,
	type OrgPublisherPage,
} from "@/src/lib/org-publishers";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

interface OrganizationSummary {
	id: string;
	logo?: string | null;
	name: string;
	slug: string;
}

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: placeName("/settings/organizations"),
	description: "The publisher pages your teams run, and their settings.",
};

/**
 * The publishers the signed-in user is on the team of. In the data a team is
 * an organization, and an approved claim links it to its public publisher
 * page; here both are one publisher, shown with that page.
 */
export default async function OrganizationsPage() {
	const session = await getServerSession();
	if (!session) {
		redirect("/login?redirect=%2Fsettings%2Forganizations");
	}

	let organizations: OrganizationSummary[] = [];
	let loadFailed = false;
	try {
		organizations = await serverFetch<OrganizationSummary[]>(
			"/api/auth/organization/list"
		);
	} catch {
		loadFailed = true;
	}
	const pages = await Promise.all(
		organizations.map((organization) =>
			fetchOrgPublishersAction(organization.id)
		)
	);

	return (
		<PageShell className="space-y-6">
			<PageHeader
				subtitle="The team behind a publisher page: its settings, members and private tools."
				title={placeName("/settings/organizations")}
			/>

			<section
				aria-label="Publisher management"
				className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-frame p-5"
				data-testid="organization-index-switcher"
			>
				<div>
					<h2 className={SECTION_TITLE}>Create or switch publishers</h2>
					<p className="mt-1 text-[13px] text-foreground/55">
						Start a publisher team, then claim its public page.
					</p>
				</div>
				<OrgSwitcher />
			</section>

			<section aria-label="Publisher list" className="space-y-3">
				{loadFailed && (
					<ErrorState description="We could not load your publishers. Try again in a moment." />
				)}
				{!loadFailed && organizations.length === 0 && (
					<EmptyState
						className="bg-frame"
						description="Create one from the menu above, then claim its public page."
						title="No publishers yet"
					/>
				)}
				{!loadFailed && organizations.length > 0 && (
					<div className="space-y-3">
						{organizations.map((organization, index) => (
							<PublisherRow
								key={organization.id}
								organization={organization}
								pages={pages[index] ?? []}
							/>
						))}
					</div>
				)}
			</section>
		</PageShell>
	);
}

/** One publisher team, shown as its public page when it has one. */
function PublisherRow({
	organization,
	pages,
}: {
	organization: OrganizationSummary;
	pages: OrgPublisherPage[];
}) {
	const page = pages[0];
	const name = page?.name ?? organization.name;
	const logo = page?.logo ?? organization.logo ?? getDiceBearUrl(name);
	return (
		<Card className="bg-frame" size="sm">
			<CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
				<div className="flex min-w-0 items-center gap-3">
					<Image
						alt=""
						className="size-10 shrink-0 rounded-xl object-cover"
						height={40}
						src={logo}
						width={40}
					/>
					<div className="min-w-0">
						<p className="truncate font-medium text-sm">{name}</p>
						<p className="truncate text-muted-foreground text-xs">
							{page ? `@${page.slug}` : "No public page linked yet"}
						</p>
					</div>
				</div>
				<div className="flex items-center gap-2">
					<Link
						className={cn(SECONDARY_ACTION, "h-9 bg-background")}
						href={
							page
								? `/publishers/${encodeURIComponent(page.slug)}`
								: "/publishers"
						}
					>
						{page ? "View page" : "Claim a page"}
					</Link>
					<Link
						className={cn(SECONDARY_ACTION, "h-9 bg-background")}
						href={`/org/${encodeURIComponent(organization.slug)}`}
					>
						Manage
					</Link>
				</div>
			</CardContent>
		</Card>
	);
}
