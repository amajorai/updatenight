import { buttonVariants } from "@updatenight/ui/components/button";
import { Card, CardContent } from "@updatenight/ui/components/card";
import { EmptyState } from "@updatenight/ui/components/empty";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ErrorState } from "@/src/components/error-state";
import OrgSwitcher from "@/src/components/org-switcher";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { getServerSession } from "@/src/lib/auth-server";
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
	title: "Organizations",
	description: "Create organizations and manage shared workspace settings.",
};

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

	return (
		<PageShell className="space-y-6" width="narrow">
			<PageHeader
				subtitle="Create a shared workspace or open one you already belong to."
				title="Organizations"
			/>

			<section
				aria-label="Organization management"
				className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5"
				data-testid="organization-index-switcher"
			>
				<div>
					<h2 className="font-medium text-sm">
						Create or switch organizations
					</h2>
					<p className="mt-1 text-muted-foreground text-xs">
						Use the menu to create a workspace or select one to manage.
					</p>
				</div>
				<OrgSwitcher />
			</section>

			<section aria-labelledby="your-organizations-title" className="space-y-3">
				<h2 className="font-semibold text-base" id="your-organizations-title">
					Your organizations
				</h2>
				{loadFailed && (
					<ErrorState description="We could not load your organizations. Try again in a moment." />
				)}
				{!loadFailed && organizations.length === 0 && (
					<EmptyState
						description="Create one from the organization menu above."
						title="No organizations yet"
					/>
				)}
				{!loadFailed && organizations.length > 0 && (
					<div className="space-y-3">
						{organizations.map((organization) => (
							<Card key={organization.id} size="sm">
								<CardContent className="flex items-center justify-between gap-4 py-4">
									<div className="min-w-0">
										<p className="truncate font-medium text-sm">
											{organization.name}
										</p>
										<p className="truncate text-muted-foreground text-xs">
											/{organization.slug}
										</p>
									</div>
									<Link
										className={buttonVariants({
											size: "sm",
											variant: "outline",
										})}
										href={`/org/${encodeURIComponent(organization.slug)}`}
									>
										Manage
									</Link>
								</CardContent>
							</Card>
						))}
					</div>
				)}
			</section>
		</PageShell>
	);
}
