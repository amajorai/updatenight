"use client";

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
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { Check, ChevronDown, Plus, Settings } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { authClient } from "@/src/lib/auth-client";

interface Organization {
	id: string;
	logo?: string | null;
	name: string;
	slug: string;
}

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
	// biome-ignore lint/performance/noImgElement: external/dynamic avatar URL
	// biome-ignore lint/correctness/useImageSize: size controlled via className
	return <img alt={name} className={`${dim} rounded object-cover`} src={src} />;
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
		if (!(name.trim() && slug)) {
			return;
		}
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
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Create Organization</DialogTitle>
				</DialogHeader>
				<form className="flex flex-col gap-4" onSubmit={handleSubmit}>
					<div className="flex flex-col gap-1.5">
						<Label className="font-medium text-sm" htmlFor="org-name">
							Name
						</Label>
						<Input
							id="org-name"
							onChange={(e) => setName(e.target.value)}
							placeholder="Acme Inc."
							value={name}
						/>
						{slug && (
							<p className="text-muted-foreground text-xs">
								Slug: <span className="font-mono">{slug}</span>
							</p>
						)}
					</div>
					{error && <p className="text-destructive text-xs">{error}</p>}
					<DialogFooter>
						<Button
							onClick={() => onOpenChange(false)}
							type="button"
							variant="outline"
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

/**
 * Organization switcher as a submenu of the user menu. Creating an
 * organization happens on /settings/organizations.
 */
export function OrgSubmenu() {
	const { activeOrg, orgs, session } = useOrganizations();

	if (!session) {
		return null;
	}

	const currentName = activeOrg?.name ?? session.user.name ?? "Personal";
	const handleSelect = async (orgId: string | null) => {
		await authClient.organization.setActive({ organizationId: orgId });
	};

	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger className="cursor-pointer gap-2">
				<OrgAvatar
					logo={activeOrg?.logo ?? session.user.image}
					name={currentName}
					size="xs"
				/>
				<span className="flex-1 truncate">{currentName}</span>
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent className="w-52 p-1.5">
				<DropdownMenuGroup>
					<DropdownMenuLabel className="px-2 py-1 font-normal text-muted-foreground text-xs">
						Personal account
					</DropdownMenuLabel>
					<DropdownMenuItem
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
					</DropdownMenuItem>
				</DropdownMenuGroup>
				{orgs.length > 0 && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuGroup>
							<DropdownMenuLabel className="px-2 py-1 font-normal text-muted-foreground text-xs">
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
				<DropdownMenuSeparator />
				{activeOrg && (
					<DropdownMenuItem
						className="cursor-pointer gap-2 rounded-lg"
						render={<Link href={`/org/${activeOrg.slug}`} />}
					>
						<Settings className="h-3.5 w-3.5 text-muted-foreground" />
						Organization settings
					</DropdownMenuItem>
				)}
				<DropdownMenuItem
					className="cursor-pointer gap-2 rounded-lg"
					render={<Link href="/settings/organizations" />}
				>
					<Plus className="h-3.5 w-3.5 text-muted-foreground" />
					Manage organizations
				</DropdownMenuItem>
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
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
			<DropdownMenu>
				<DropdownMenuTrigger className="flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-sm outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring">
					<OrgAvatar logo={currentLogo} name={currentName} />
					<span className="max-w-[120px] truncate">{currentName}</span>
					<ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-52 p-1.5">
					<DropdownMenuGroup>
						<DropdownMenuLabel className="px-2 py-1 font-normal text-muted-foreground text-xs">
							Personal Account
						</DropdownMenuLabel>
						<DropdownMenuItem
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
						</DropdownMenuItem>
					</DropdownMenuGroup>
					{orgs.length > 0 && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuGroup>
								<DropdownMenuLabel className="px-2 py-1 font-normal text-muted-foreground text-xs">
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
									onClick={() => router.push(`/org/${activeOrg.slug}`)}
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
				onCreated={handleCreated}
				onOpenChange={setCreateOpen}
				open={createOpen}
			/>
		</>
	);
}
