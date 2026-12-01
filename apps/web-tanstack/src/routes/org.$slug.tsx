import { createFileRoute } from "@tanstack/react-router";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@updatenight/ui/components/tabs";
import { useEffect, useState } from "react";

import { authClient } from "@/lib/auth-client";
import { GeneralTab } from "@/components/org-settings/org-general-tab";
import { InvitationsTab, MembersTab } from "@/components/org-settings/org-members-tabs";
import { type FullOrg, OrgAvatar } from "@/components/org-settings/org-shared";

export const Route = createFileRoute("/org/$slug")({
	head: () => ({ meta: [{ title: "Organization Settings — Update Night" }] }),
	component: OrgSettingsPage,
});

function OrgSettingsPage() {
	const { slug } = Route.useParams();
	const { data: session } = authClient.useSession();
	const [org, setOrg] = useState<FullOrg | null>(null);
	const [loading, setLoading] = useState(true);
	const [notFound, setNotFound] = useState(false);

	useEffect(() => {
		if (!session) return;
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
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="text-sm text-muted-foreground">Sign in to manage organizations.</p>
			</div>
		);
	}

	if (loading) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<span className="h-5 w-5 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground inline-block" />
			</div>
		);
	}

	if (notFound || !org) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="text-sm text-muted-foreground">Organization not found.</p>
			</div>
		);
	}

	const currentMember = org.members.find((m) => m.userId === session.user.id);
	if (!currentMember) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<p className="text-sm text-muted-foreground">You are not a member of this organization.</p>
			</div>
		);
	}

	const currentRole = currentMember.role;

	function handleOrgUpdated(updated: Partial<FullOrg>) {
		setOrg((prev) => prev ? { ...prev, ...updated } : prev);
	}

	return (
		<div className="container mx-auto max-w-2xl space-y-4 px-4 py-8">
			<div className="flex items-center gap-3 mb-6">
				<OrgAvatar logo={org.logo} name={org.name} size="sm" />
				<div>
					<h1 className="font-semibold text-2xl">{org.name}</h1>
					<p className="text-muted-foreground text-sm">Organization Settings</p>
				</div>
			</div>

			<Tabs defaultValue="general">
				<TabsList variant="line">
					<TabsTrigger value="general">General</TabsTrigger>
					<TabsTrigger value="members">Members</TabsTrigger>
					<TabsTrigger value="invitations">Invitations</TabsTrigger>
				</TabsList>

				<TabsContent value="general">
					<GeneralTab
						currentRole={currentRole}
						org={org}
						onOrgUpdated={handleOrgUpdated}
					/>
				</TabsContent>

				<TabsContent value="members">
					<MembersTab
						currentRole={currentRole}
						currentUserId={session.user.id}
						org={org}
						onOrgUpdated={handleOrgUpdated}
					/>
				</TabsContent>

				<TabsContent value="invitations">
					<InvitationsTab
						currentRole={currentRole}
						org={org}
						onOrgUpdated={handleOrgUpdated}
					/>
				</TabsContent>
			</Tabs>
		</div>
	);
}
