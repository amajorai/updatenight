import { useNavigate } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { Check, ChevronDown, Plus, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

type Organization = {
	id: string;
	name: string;
	slug: string;
	logo?: string | null;
};

function toSlug(name: string) {
	return name
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function OrgAvatar({
	name,
	logo,
	size = "sm",
}: {
	name: string;
	logo?: string | null;
	size?: "sm" | "xs";
}) {
	const dim = size === "xs" ? "h-4 w-4" : "h-5 w-5";
	const src = logo ?? getDiceBearUrl(name);
	return (
		<img
			alt={name}
			className={`${dim} rounded object-cover`}
			src={src}
		/>
	);
}

function CreateOrgDialog({
	open,
	onOpenChange,
	onCreated,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreated: (org: Organization) => void;
}) {
	const [name, setName] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const slug = toSlug(name);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!name.trim() || !slug) return;
		setLoading(true);
		setError(null);
		const { data, error: err } = await authClient.organization.create({
			name: name.trim(),
			slug,
		});
		setLoading(false);
		if (err) {
			setError(err.message ?? "Failed to create organization");
			return;
		}
		if (data) {
			onCreated(data as Organization);
			onOpenChange(false);
			setName("");
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Create Organization</DialogTitle>
				</DialogHeader>
				<form className="flex flex-col gap-4" onSubmit={handleSubmit}>
					<div className="flex flex-col gap-1.5">
						<Label className="text-sm font-medium" htmlFor="org-name">
							Name
						</Label>
						<Input
							id="org-name"
							placeholder="Acme Inc."
							value={name}
							onChange={(e) => setName(e.target.value)}
						/>
						{slug && (
							<p className="text-xs text-muted-foreground">
								Slug: <span className="font-mono">{slug}</span>
							</p>
						)}
					</div>
					{error && <p className="text-xs text-destructive">{error}</p>}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button disabled={!slug || loading} type="submit">
							{loading ? "Creating…" : "Create"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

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
				open={createOpen}
				onCreated={handleCreated}
				onOpenChange={setCreateOpen}
			/>
		</>
	);
}
