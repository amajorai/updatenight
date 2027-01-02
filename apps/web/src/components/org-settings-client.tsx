"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Tabs, TabsList, TabsTrigger } from "@updatenight/ui/components/tabs";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { VerifiedBadge } from "@updatenight/ui/components/verified-badge";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorState } from "@/src/components/error-state";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { TabPanels } from "@/src/components/motion/tab-panels";
import { PageShell } from "@/src/components/page-shell";
import { SignInLink } from "@/src/components/sign-in-link";
import { authClient } from "@/src/lib/auth-client";
import {
	fetchOrgPublishersAction,
	type OrgPublisherPage,
} from "@/src/lib/org-publishers";
import {
	type PublisherProblem,
	publisherProblem,
} from "@/src/lib/publisher-problem";
import { TeamJobsTab } from "./jobs/team-jobs-tab";
import { DomainsTab } from "./org-domains/domains-tab";
import { GeneralTab } from "./org-settings-general-tab";
import { InvitationsTab, MembersTab } from "./org-settings-members-tab";
import { OrgSettingsSkeleton } from "./org-settings-skeleton";
import type { FullOrg } from "./org-settings-types";

const SETTINGS_TABS = [
	"general",
	"members",
	"invitations",
	"domains",
	"jobs",
] as const;

function OrgAvatar({
	name,
	logo,
	size = "md",
}: {
	name: string;
	logo?: string | null;
	size?: "sm" | "md" | "lg";
}) {
	const dims = { sm: "h-8 w-8", md: "h-14 w-14", lg: "h-16 w-16" };
	return (
		<UserAvatar
			className={`${dims[size]} rounded-xl`}
			image={logo}
			name={name}
		/>
	);
}

/** What stands in place of the settings when they cannot be shown. */
function PublisherProblemPage({
	onRetry,
	problem,
}: {
	onRetry: () => void;
	problem: PublisherProblem;
}) {
	if (problem === "failed") {
		return (
			<PageShell width="narrow">
				<ErrorState onRetry={onRetry} />
			</PageShell>
		);
	}
	return (
		<PageShell width="narrow">
			{problem === "missing" ? (
				<EmptyState
					description="It may have been deleted, or the link is wrong."
					title="Publisher not found"
				/>
			) : (
				<EmptyState
					description="Ask an owner of this publisher to invite you."
					title="You are not on this publisher's team"
				/>
			)}
		</PageShell>
	);
}

export function OrgSettingsClient() {
	const params = useParams<{ slug: string }>();
	const slug = params.slug;
	const { data: session, isPending } = authClient.useSession();
	const userId = session?.user.id;
	const [org, setOrg] = useState<FullOrg | null>(null);
	const [pages, setPages] = useState<OrgPublisherPage[]>([]);
	const [loading, setLoading] = useState(true);
	const [problem, setProblem] = useState<PublisherProblem | null>(null);
	const [attempt, setAttempt] = useState(0);
	// The open tab lives in the address (?tab=domains), so a reload, Back and
	// Forward and a link from elsewhere open the same tab.
	const searchParams = useSearchParams();
	const asked = searchParams.get("tab") ?? "";
	const tab = (SETTINGS_TABS as readonly string[]).includes(asked)
		? asked
		: "general";
	const showTab = (value: string) => {
		const url = new URL(window.location.href);
		if (value === "general") {
			url.searchParams.delete("tab");
		} else {
			url.searchParams.set("tab", value);
		}
		// Without a state of its own: Next takes a call with its state for one of
		// its own, and the page would never hear of the new address.
		window.history.replaceState(null, "", url);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` loads the publisher again after a failure
	useEffect(() => {
		// By the person, not the session: it is read again when the window comes
		// back or somebody leaves the team, and the page must stay as it is.
		if (!userId) {
			return;
		}
		setLoading(true);
		setProblem(null);
		authClient.organization
			.getFullOrganization({ query: { organizationSlug: slug } })
			.then(({ data, error }) => {
				if (error || !data) {
					setProblem(publisherProblem(error));
				} else {
					setOrg(data as FullOrg);
					fetchOrgPublishersAction((data as FullOrg).id)
						.then(setPages)
						.catch(() => setPages([]));
				}
			})
			.catch(() => setProblem("failed"))
			.finally(() => setLoading(false));
	}, [attempt, slug, userId]);

	if (isPending && !session) {
		return <OrgSettingsSkeleton />;
	}

	if (!session) {
		return (
			<PageShell width="narrow">
				<EmptyState
					action={<SignInLink className={buttonVariants({ size: "sm" })} />}
					description="Sign in to manage your publisher."
					title="Sign in required"
				/>
			</PageShell>
		);
	}

	if (loading) {
		return <OrgSettingsSkeleton />;
	}

	const currentMember = org?.members.find((m) => m.userId === session.user.id);
	if (problem || !org || !currentMember) {
		return (
			<PublisherProblemPage
				onRetry={() => setAttempt((count) => count + 1)}
				problem={problem ?? (org ? "not-on-team" : "failed")}
			/>
		);
	}

	const currentRole = currentMember.role;

	function handleOrgUpdated(updated: Partial<FullOrg>) {
		setOrg((prev) => (prev ? { ...prev, ...updated } : prev));
	}

	return (
		<PageShell className="space-y-4" width="narrow">
			<PublisherHeader org={org} pages={pages} />

			<Tabs
				data-swipe-tabs=""
				onValueChange={(value) => showTab(String(value))}
				value={tab}
			>
				{/* All five fit on a phone; on a very small one the row scrolls. The
				    padding leaves room for the line under a tab and the focus ring. */}
				<div className="-mx-1 -mt-1 overflow-x-auto px-1 pt-1 pb-1.5 [scrollbar-width:none]">
					<TabsList
						className="max-sm:gap-0 max-sm:px-0 max-sm:*:px-1.5 max-sm:*:text-[13px]"
						variant="line"
					>
						<TabsTrigger value="general">General</TabsTrigger>
						<TabsTrigger value="members">Members</TabsTrigger>
						<TabsTrigger value="invitations">Invitations</TabsTrigger>
						<TabsTrigger value="domains">Domains</TabsTrigger>
						<TabsTrigger value="jobs">Jobs</TabsTrigger>
					</TabsList>
				</div>

				<TabPanels
					name="publisher-settings"
					panels={[
						{
							content: (
								<GeneralTab
									currentRole={currentRole}
									onOrgUpdated={handleOrgUpdated}
									org={org}
								/>
							),
							value: "general",
						},
						{
							content: (
								<MembersTab
									currentRole={currentRole}
									currentUserId={session.user.id}
									onOrgUpdated={handleOrgUpdated}
									org={org}
								/>
							),
							value: "members",
						},
						{
							content: (
								<InvitationsTab
									currentRole={currentRole}
									onOrgUpdated={handleOrgUpdated}
									org={org}
								/>
							),
							value: "invitations",
						},
						{
							content: <DomainsTab currentRole={currentRole} orgId={org.id} />,
							value: "domains",
						},
						{
							content: (
								<TeamJobsTab
									currentRole={currentRole}
									orgId={org.id}
									orgSlug={org.slug}
								/>
							),
							value: "jobs",
						},
					]}
					value={tab}
				/>
			</Tabs>
		</PageShell>
	);
}

/**
 * The head of the settings page, drawn like the public publisher page: the
 * organization is the team behind that page, not a separate thing. With a
 * linked page it shows that page and links to it; without one it offers to
 * claim one.
 */
function PublisherHeader({
	org,
	pages,
}: {
	org: FullOrg;
	pages: OrgPublisherPage[];
}) {
	const page = pages[0];
	const name = page?.name ?? org.name;
	return (
		<header
			className="mb-8 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between"
			data-testid="publisher-settings-header"
		>
			<div className="flex min-w-0 items-center gap-4">
				<OrgAvatar logo={page?.logo ?? org.logo} name={name} size="lg" />
				<div className="min-w-0">
					<h1 className="break-words font-display font-normal text-[36px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[44px]">
						{name}
					</h1>
					<p className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-foreground/60">
						{page ? (
							<>
								<span>@{page.slug}</span>
								<span aria-hidden="true">·</span>
								<span>Publisher settings</span>
								{page.verified && (
									<VerifiedBadge domain={page.verifiedDomain} />
								)}
							</>
						) : (
							<span>Publisher settings · no public page linked yet</span>
						)}
					</p>
				</div>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				{pages.map((p) => (
					<Link
						className={SECONDARY_ACTION}
						href={`/publishers/${encodeURIComponent(p.slug)}`}
						key={p._id}
					>
						{pages.length > 1 ? p.name : "View public page"}
						<ArrowUpRight aria-hidden="true" className="size-4" />
					</Link>
				))}
				{!page && (
					<Link className={PRIMARY_ACTION} href="/publishers">
						Find your page to claim
					</Link>
				)}
			</div>
		</header>
	);
}
