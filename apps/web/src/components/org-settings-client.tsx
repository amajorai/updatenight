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
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { authClient } from "@/src/lib/auth-client";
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
					description="Sign in to manage organizations."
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
					title="Organization not found"
				/>
			</PageShell>
		);
	}

	const currentMember = org.members.find((m) => m.userId === session.user.id);
	if (!currentMember) {
		return (
			<PageShell width="narrow">
				<EmptyState
					description="Ask an owner of this organization to invite you."
					title="You are not a member of this organization"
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
			<PageHeader
				className="mb-6"
				subtitle="Organization settings"
				title={
					<span className="flex items-center gap-3">
						<OrgAvatar logo={org.logo} name={org.name} size="sm" />
						{org.name}
					</span>
				}
			/>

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
