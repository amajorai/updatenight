"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import Loader from "@updatenight/ui/components/loader";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@updatenight/ui/components/tabs";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { ArrowUpRight, Check } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { PageShell } from "@/src/components/page-shell";
import { authClient } from "@/src/lib/auth-client";
import {
	fetchOrgPublishersAction,
	type OrgPublisherPage,
} from "@/src/lib/org-publishers";
import { GeneralTab } from "./org-settings-general-tab";
import { InvitationsTab, MembersTab } from "./org-settings-members-tab";
import type { FullOrg } from "./org-settings-types";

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
	const px = { sm: 32, md: 56, lg: 64 };
	return (
		<Image
			alt={name}
			className={`${dims[size]} rounded-xl object-cover`}
			height={px[size]}
			src={logo ?? getDiceBearUrl(name)}
			width={px[size]}
		/>
	);
}

export function OrgSettingsClient() {
	const params = useParams<{ slug: string }>();
	const slug = params.slug;
	const { data: session } = authClient.useSession();
	const [org, setOrg] = useState<FullOrg | null>(null);
	const [pages, setPages] = useState<OrgPublisherPage[]>([]);
	const [loading, setLoading] = useState(true);
	const [notFound, setNotFound] = useState(false);

	useEffect(() => {
		if (!session) {
			return;
		}
		setLoading(true);
		authClient.organization
			.getFullOrganization({ query: { organizationSlug: slug } })
			.then(({ data, error }) => {
				if (error || !data) {
					setNotFound(true);
				} else {
					setOrg(data as FullOrg);
					fetchOrgPublishersAction((data as FullOrg).id)
						.then(setPages)
						.catch(() => setPages([]));
				}
			})
			.finally(() => setLoading(false));
	}, [session, slug]);

	if (!session) {
		return (
			<PageShell width="narrow">
				<EmptyState
					action={
						<Link className={buttonVariants({ size: "sm" })} href="/login">
							Sign in
						</Link>
					}
					description="Sign in to manage your publisher."
					title="Sign in required"
				/>
			</PageShell>
		);
	}

	if (loading) {
		return <Loader />;
	}

	if (notFound || !org) {
		return (
			<PageShell width="narrow">
				<EmptyState
					description="It may have been deleted, or the link is wrong."
					title="Publisher not found"
				/>
			</PageShell>
		);
	}

	const currentMember = org.members.find((m) => m.userId === session.user.id);
	if (!currentMember) {
		return (
			<PageShell width="narrow">
				<EmptyState
					description="Ask an owner of this publisher to invite you."
					title="You are not on this publisher's team"
				/>
			</PageShell>
		);
	}

	const currentRole = currentMember.role;

	function handleOrgUpdated(updated: Partial<FullOrg>) {
		setOrg((prev) => (prev ? { ...prev, ...updated } : prev));
	}

	return (
		<PageShell className="space-y-4" width="narrow">
			<PublisherHeader org={org} pages={pages} />

			<Tabs defaultValue="general">
				<TabsList variant="line">
					<TabsTrigger value="general">General</TabsTrigger>
					<TabsTrigger value="members">Members</TabsTrigger>
					<TabsTrigger value="invitations">Invitations</TabsTrigger>
				</TabsList>

				<TabsContent value="general">
					<GeneralTab
						currentRole={currentRole}
						onOrgUpdated={handleOrgUpdated}
						org={org}
					/>
				</TabsContent>

				<TabsContent value="members">
					<MembersTab
						currentRole={currentRole}
						currentUserId={session.user.id}
						onOrgUpdated={handleOrgUpdated}
						org={org}
					/>
				</TabsContent>

				<TabsContent value="invitations">
					<InvitationsTab
						currentRole={currentRole}
						onOrgUpdated={handleOrgUpdated}
						org={org}
					/>
				</TabsContent>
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
					<p className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-foreground/45">
						{page ? (
							<>
								<span>@{page.slug}</span>
								<span aria-hidden="true">·</span>
								<span>Publisher settings</span>
								{page.verified && (
									<span className={`${TAG} h-6`}>
										<Check aria-hidden="true" className="size-3" />
										Verified
									</span>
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
