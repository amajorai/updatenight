import { useNavigate } from "@tanstack/react-router";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { OrgAvatar } from "@updatenight/ui/components/org-avatar";
import {
	CreateOrgDialog,
	type Organization,
} from "@updatenight/ui/components/org-create-dialog";
import { Check, ChevronDown, Plus, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

export default function OrgSwitcher() {
	const { data: session } = authClient.useSession();
	const { data: activeOrg } = authClient.useActiveOrganization();
	const [orgs, setOrgs] = useState<Organization[]>([]);
	const [createOpen, setCreateOpen] = useState(false);
	const navigate = useNavigate();

	const loadOrgs = () => {
		if (!session) return;
		authClient.organization.list().then(({ data }) => {
			if (data) setOrgs(data as Organization[]);
		});
	};

	useEffect(() => {
		loadOrgs();
	}, [session]);

	if (!session) return null;

	const currentName = activeOrg?.name ?? session.user.name ?? "Personal";
	const currentLogo = activeOrg?.logo ?? session.user.image;

	const handleSelect = async (orgId: string | null) => {
		await authClient.organization.setActive({ organizationId: orgId });
	};

	const handleCreated = async (org: Organization) => {
		setOrgs((prev) => [...prev, org]);
		await authClient.organization.setActive({ organizationId: org.id });
	};

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring">
					<OrgAvatar logo={currentLogo} name={currentName} />
					<span className="max-w-[120px] truncate">{currentName}</span>
					<ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-52 p-1.5">
					<DropdownMenuGroup>
						<DropdownMenuLabel className="px-2 py-1 text-xs text-muted-foreground font-normal">
							Personal Account
						</DropdownMenuLabel>
						<DropdownMenuItem
							className="cursor-pointer gap-2 rounded-lg"
							onClick={() => handleSelect(null)}
						>
							<OrgAvatar logo={session.user.image} name={session.user.name ?? "Personal"} size="xs" />
							<span className="flex-1 truncate">{session.user.name ?? "Personal"}</span>
							{!activeOrg && <Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
						</DropdownMenuItem>
					</DropdownMenuGroup>
					{orgs.length > 0 && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuGroup>
								<DropdownMenuLabel className="px-2 py-1 text-xs text-muted-foreground font-normal">
									Organizations
								</DropdownMenuLabel>
								{orgs.map((org) => (
									<DropdownMenuItem
										className="cursor-pointer gap-2 rounded-lg"
										key={org.id}
										onClick={() => handleSelect(org.id)}
									>
										<OrgAvatar logo={org.logo} name={org.name} size="xs" />
										<span className="flex-1 truncate">{org.name}</span>
										{activeOrg?.id === org.id && (
											<Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
										)}
									</DropdownMenuItem>
								))}
							</DropdownMenuGroup>
						</>
					)}
					{activeOrg && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuGroup>
								<DropdownMenuItem
									className="cursor-pointer gap-2 rounded-lg"
									onClick={() => navigate({ to: "/org/$slug", params: { slug: activeOrg.slug } })}
								>
									<Settings className="h-3.5 w-3.5 text-muted-foreground" />
									Organization Settings
								</DropdownMenuItem>
							</DropdownMenuGroup>
						</>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						className="cursor-pointer gap-2 rounded-lg text-muted-foreground"
						onClick={() => setCreateOpen(true)}
					>
						<Plus className="h-3.5 w-3.5" />
						Create Organization
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<CreateOrgDialog
				createOrganization={(input) => authClient.organization.create(input)}
				open={createOpen}
				onCreated={handleCreated}
				onOpenChange={setCreateOpen}
			/>
		</>
	);
}
