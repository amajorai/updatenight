"use client";

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerLabel,
	DropDrawerSeparator,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { OrgAvatar } from "@updatenight/ui/components/org-avatar";
import {
	CreateOrgDialog,
	type Organization,
} from "@updatenight/ui/components/org-create-dialog";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { Check, ChevronDown, Plus, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { authClient } from "@/src/lib/auth-client";

function useOrganizations() {
	const { data: session } = authClient.useSession();
	const { data: activeOrg } = authClient.useActiveOrganization();
	const [orgs, setOrgs] = useState<Organization[]>([]);

	const loadOrgs = useCallback(() => {
		if (!session) {
			return;
		}
		authClient.organization.list().then(({ data }) => {
			if (data) {
				setOrgs(data as Organization[]);
			}
		});
	}, [session]);

	useEffect(() => {
		loadOrgs();
	}, [loadOrgs]);

	return { activeOrg, orgs, session, setOrgs };
}

const subscribeNothing = () => () => undefined;

/**
 * False during the server render and hydration, true afterwards. The client
 * session store can already hold a session while hydrating (the header loaded
 * it), but the server render never has one, so the trigger waits for this.
 */
function useHydrated() {
	return useSyncExternalStore(
		subscribeNothing,
		() => true,
		() => false
	);
}

export default function OrgSwitcher() {
	const { activeOrg, orgs, session, setOrgs } = useOrganizations();
	const [createOpen, setCreateOpen] = useState(false);
	const router = useRouter();
	const hydrated = useHydrated();

	if (!hydrated) {
		return <Skeleton className="h-7 w-32 rounded-md" />;
	}

	if (!session) {
		return null;
	}

	const currentName = activeOrg?.name ?? session.user.name ?? "Personal";
	const currentLogo = activeOrg?.logo ?? session.user.image;

	const handleSelect = async (orgId: string | null) => {
		await authClient.organization.setActive({ organizationId: orgId });
	};

	const handleCreated = async (org: Organization) => {
		setOrgs((prev) => [...prev, org]);
		await authClient.organization.setActive({ organizationId: org.id });
		router.refresh();
	};

	return (
		<>
			<DropDrawer>
				<DropDrawerTrigger className="flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-sm outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring">
					<OrgAvatar logo={currentLogo} name={currentName} />
					<span className="max-w-[120px] truncate">{currentName}</span>
					<ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
				</DropDrawerTrigger>
				<DropDrawerContent align="start" className="w-52 p-1.5">
					<DropDrawerGroup>
						<DropDrawerLabel className="px-2 py-1 font-normal text-muted-foreground text-xs">
							Personal Account
						</DropDrawerLabel>
						<DropDrawerItem
							className="cursor-pointer gap-2 rounded-lg"
							onClick={() => handleSelect(null)}
						>
							<OrgAvatar
								logo={session.user.image}
								name={session.user.name ?? "Personal"}
								size="xs"
							/>
							<span className="flex-1 truncate">
								{session.user.name ?? "Personal"}
							</span>
							{!activeOrg && (
								<Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
							)}
						</DropDrawerItem>
					</DropDrawerGroup>
					{orgs.length > 0 && (
						<>
							<DropDrawerSeparator />
							<DropDrawerGroup>
								<DropDrawerLabel className="px-2 py-1 font-normal text-muted-foreground text-xs">
									Publishers
								</DropDrawerLabel>
								{orgs.map((org) => (
									<DropDrawerItem
										className="cursor-pointer gap-2 rounded-lg"
										key={org.id}
										onClick={() => handleSelect(org.id)}
									>
										<OrgAvatar logo={org.logo} name={org.name} size="xs" />
										<span className="flex-1 truncate">{org.name}</span>
										{activeOrg?.id === org.id && (
											<Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
										)}
									</DropDrawerItem>
								))}
							</DropDrawerGroup>
						</>
					)}
					{activeOrg && (
						<>
							<DropDrawerSeparator />
							<DropDrawerGroup>
								<DropDrawerItem
									className="cursor-pointer gap-2 rounded-lg"
									afterClose={() => router.push(`/org/${activeOrg.slug}`)}
								>
									<Settings className="h-3.5 w-3.5 text-muted-foreground" />
									Publisher settings
								</DropDrawerItem>
							</DropDrawerGroup>
						</>
					)}
					<DropDrawerSeparator />
					<DropDrawerItem
						className="cursor-pointer gap-2 rounded-lg text-muted-foreground"
						afterClose={() => setCreateOpen(true)}
					>
						<Plus className="h-3.5 w-3.5" />
						Create publisher
					</DropDrawerItem>
				</DropDrawerContent>
			</DropDrawer>
			<CreateOrgDialog
				createOrganization={(input) => authClient.organization.create(input)}
				onCreated={handleCreated}
				onOpenChange={setCreateOpen}
				open={createOpen}
			/>
		</>
	);
}
