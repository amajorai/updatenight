import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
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
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@updatenight/ui/components/tabs";
import { MoreHorizontal, Trash2, UserMinus, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sileo } from "sileo";

import { authClient } from "@/lib/auth-client";
import { getDiceBearUrl } from "@/lib/avatar";
import { env } from "@updatenight/env/web";

export const Route = createFileRoute("/org/$slug")({
	head: () => ({ meta: [{ title: "Organization Settings — Update Night" }] }),
	component: OrgSettingsPage,
});

type OrgMember = {
	id: string;
	userId: string;
	role: "owner" | "admin" | "member";
	user: { id: string; name: string; email: string; image?: string | null };
};

type OrgInvitation = {
	id: string;
	email: string;
	role: string;
	status: string;
	expiresAt: string | Date;
};

type FullOrg = {
	id: string;
	name: string;
	slug: string;
	logo?: string | null;
	members: OrgMember[];
	invitations: OrgInvitation[];
};

function OrgAvatar({ name, logo, size = "md" }: { name: string; logo?: string | null; size?: "sm" | "md" | "lg" }) {
	const dims = { sm: "h-8 w-8", md: "h-14 w-14", lg: "h-16 w-16" };
	return (
		<img
			alt={name}
			className={`${dims[size]} rounded-xl object-cover`}
			src={logo ?? getDiceBearUrl(name)}
		/>
	);
}

function RoleBadge({ role }: { role: string }) {
	const styles: Record<string, string> = {
		owner: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
		admin: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
		member: "bg-foreground/5 text-muted-foreground",
	};
	return (
		<span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${styles[role] ?? styles.member}`}>
			{role}
		</span>
	);
}

function GeneralTab({
	org,
	currentRole,
	onOrgUpdated,
}: {
	org: FullOrg;
	currentRole: string;
	onOrgUpdated: (updated: Partial<FullOrg>) => void;
}) {
	const navigate = useNavigate();
	const [name, setName] = useState(org.name);
	const [nameSaving, setNameSaving] = useState(false);
	const [logoUploading, setLogoUploading] = useState(false);
	const [localLogo, setLocalLogo] = useState<string | null | undefined>(org.logo);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deleteConfirm, setDeleteConfirm] = useState("");
	const [deleting, setDeleting] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	const canEdit = currentRole === "owner" || currentRole === "admin";

	async function handleNameSave(e: React.FormEvent) {
		e.preventDefault();
		if (!name.trim() || name === org.name) return;
		setNameSaving(true);
		const { error } = await authClient.organization.update({
			organizationId: org.id,
			data: { name: name.trim() },
		});
		setNameSaving(false);
		if (error) {
			sileo.error({ title: "Failed to update name", description: error.message });
			return;
		}
		onOrgUpdated({ name: name.trim() });
		sileo.success({ title: "Organization name updated" });
	}

	async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) return;
		setLogoUploading(true);
		try {
			const formData = new FormData();
			formData.append("logo", file);
			const res = await fetch(`${env.VITE_SERVER_URL}/api/organizations/${org.id}/logo`, {
				method: "POST",
				credentials: "include",
				body: formData,
			});
			if (!res.ok) {
				const body = await res.json().catch(() => ({})) as { error?: string };
				sileo.error({ title: "Upload failed", description: body.error ?? "Unknown error" });
				return;
			}
			const data = await res.json() as { logo?: string };
			setLocalLogo(data.logo ?? null);
			onOrgUpdated({ logo: data.logo ?? null });
			sileo.success({ title: "Logo updated" });
		} catch (err) {
			sileo.error({ title: "Upload failed", description: err instanceof Error ? err.message : "Network error" });
		} finally {
			setLogoUploading(false);
			if (fileRef.current) fileRef.current.value = "";
		}
	}

	async function handleLogoRemove() {
		setLogoUploading(true);
		try {
			const res = await fetch(`${env.VITE_SERVER_URL}/api/organizations/${org.id}/logo`, {
				method: "DELETE",
				credentials: "include",
			});
			if (!res.ok) {
				sileo.error({ title: "Remove failed" });
				return;
			}
			setLocalLogo(null);
			onOrgUpdated({ logo: null });
			sileo.success({ title: "Logo removed" });
		} catch {
			sileo.error({ title: "Remove failed" });
		} finally {
			setLogoUploading(false);
		}
	}

	async function handleDelete() {
		if (deleteConfirm !== org.name) return;
		setDeleting(true);
		const { error } = await authClient.organization.delete({ organizationId: org.id });
		setDeleting(false);
		if (error) {
			sileo.error({ title: "Failed to delete", description: error.message });
			return;
		}
		sileo.success({ title: "Organization deleted" });
		await authClient.organization.setActive({ organizationId: null });
		navigate({ to: "/" });
	}

	return (
		<div className="space-y-4">
			{/* Logo */}
			<Card size="sm">
				<CardHeader>
					<CardTitle>Logo</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="flex items-center gap-4">
						<DropdownMenu>
							<DropdownMenuTrigger
								className="shrink-0 cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
								disabled={!canEdit || logoUploading}
							>
								<div className="relative h-14 w-14 overflow-hidden rounded-xl">
									<img
										alt={name}
										className="h-full w-full object-cover"
										src={localLogo ?? getDiceBearUrl(org.name)}
									/>
									{logoUploading && (
										<div className="absolute inset-0 flex items-center justify-center bg-black/40">
											<span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
										</div>
									)}
								</div>
							</DropdownMenuTrigger>
							{canEdit && (
								<DropdownMenuContent align="start">
									<DropdownMenuGroup>
										<DropdownMenuItem onClick={() => fileRef.current?.click()}>
											Change logo
										</DropdownMenuItem>
										{localLogo && (
											<DropdownMenuItem
												className="text-destructive focus:text-destructive"
												onClick={handleLogoRemove}
											>
												Remove logo
											</DropdownMenuItem>
										)}
									</DropdownMenuGroup>
								</DropdownMenuContent>
							)}
						</DropdownMenu>
						<div>
							<p className="font-medium text-sm">{org.name}</p>
							<p className="text-muted-foreground text-xs">/{org.slug}</p>
						</div>
					</div>
					<input
						accept="image/jpeg,image/png,image/webp,image/gif"
						className="hidden"
						onChange={handleLogoChange}
						ref={fileRef}
						type="file"
					/>
				</CardContent>
			</Card>

			{/* Name */}
			<Card size="sm">
				<CardHeader>
					<CardTitle>Organization Name</CardTitle>
				</CardHeader>
				<CardContent>
					<form className="flex gap-2" onSubmit={handleNameSave}>
						<Input
							disabled={!canEdit}
							placeholder="Organization name"
							value={name}
							onChange={(e) => setName(e.target.value)}
						/>
						{canEdit && (
							<Button disabled={nameSaving || name === org.name || !name.trim()} size="sm" type="submit">
								{nameSaving ? "Saving…" : "Save"}
							</Button>
						)}
					</form>
				</CardContent>
			</Card>

			{/* Danger zone */}
			{currentRole === "owner" && (
				<Card size="sm" className="border border-destructive/20">
					<CardHeader>
						<CardTitle className="text-destructive">Danger Zone</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="flex items-center justify-between">
							<div>
								<p className="text-sm font-medium">Delete organization</p>
								<p className="text-muted-foreground text-xs mt-0.5">
									Permanently deletes the org and all associated data.
								</p>
							</div>
							<Button size="sm" variant="destructive" onClick={() => setDeleteOpen(true)}>
								<Trash2 className="h-3.5 w-3.5" />
								Delete
							</Button>
						</div>
					</CardContent>
				</Card>
			)}

			<Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete Organization</DialogTitle>
					</DialogHeader>
					<div className="space-y-3">
						<p className="text-sm text-muted-foreground">
							This action cannot be undone. Type <strong className="text-foreground">{org.name}</strong> to confirm.
						</p>
						<Input
							placeholder={org.name}
							value={deleteConfirm}
							onChange={(e) => setDeleteConfirm(e.target.value)}
						/>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancel</Button>
						<Button
							disabled={deleteConfirm !== org.name || deleting}
							variant="destructive"
							onClick={handleDelete}
						>
							{deleting ? "Deleting…" : "Delete Organization"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function MembersTab({
	org,
	currentUserId,
	currentRole,
	onOrgUpdated,
}: {
	org: FullOrg;
	currentUserId: string;
	currentRole: string;
	onOrgUpdated: (updated: Partial<FullOrg>) => void;
}) {
	const navigate = useNavigate();
	const canManage = currentRole === "owner" || currentRole === "admin";

	async function handleRoleChange(memberId: string, role: "owner" | "admin" | "member") {
		const { error } = await authClient.organization.updateMemberRole({
			organizationId: org.id,
			memberId,
			role,
		});
		if (error) {
			sileo.error({ title: "Failed to update role", description: error.message });
			return;
		}
		onOrgUpdated({
			members: org.members.map((m) => m.id === memberId ? { ...m, role } : m),
		});
		sileo.success({ title: "Role updated" });
	}

	async function handleRemove(member: OrgMember) {
		const isSelf = member.userId === currentUserId;
		const action = isSelf
			? authClient.organization.leave({ organizationId: org.id })
			: authClient.organization.removeMember({ memberIdOrEmail: member.id, organizationId: org.id });

		const { error } = await action;
		if (error) {
			sileo.error({ title: "Failed to remove member", description: error.message });
			return;
		}

		if (isSelf) {
			await authClient.organization.setActive({ organizationId: null });
			navigate({ to: "/" });
			return;
		}

		onOrgUpdated({ members: org.members.filter((m) => m.id !== member.id) });
		sileo.success({ title: "Member removed" });
	}

	return (
		<Card size="sm">
			<CardHeader>
				<CardTitle>Members ({org.members.length})</CardTitle>
			</CardHeader>
			<CardContent>
				<div className="divide-y divide-border/50">
					{org.members.map((member) => {
						const isSelf = member.userId === currentUserId;
						const canChangeRole = canManage && member.role !== "owner" && !isSelf;
						const canRemove = (canManage && member.role !== "owner") || isSelf;

						return (
							<div className="flex items-center gap-3 py-3 first:pt-0 last:pb-0" key={member.id}>
								<img
									alt={member.user.name}
									className="h-8 w-8 rounded-full object-cover"
									src={member.user.image ?? getDiceBearUrl(member.user.name)}
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium">
										{member.user.name}
										{isSelf && <span className="ml-1 text-muted-foreground font-normal">(you)</span>}
									</p>
									<p className="truncate text-xs text-muted-foreground">{member.user.email}</p>
								</div>
								<RoleBadge role={member.role} />
								{(canChangeRole || canRemove) && (
									<DropdownMenu>
										<DropdownMenuTrigger className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground">
											<MoreHorizontal className="h-4 w-4" />
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end">
											<DropdownMenuGroup>
												{canChangeRole && (
													<>
														{member.role !== "admin" && (
															<DropdownMenuItem onClick={() => handleRoleChange(member.id, "admin")}>
																Make admin
															</DropdownMenuItem>
														)}
														{member.role !== "member" && (
															<DropdownMenuItem onClick={() => handleRoleChange(member.id, "member")}>
																Make member
															</DropdownMenuItem>
														)}
													</>
												)}
												{canRemove && (
													<DropdownMenuItem
														className="text-destructive focus:text-destructive"
														onClick={() => handleRemove(member)}
													>
														<UserMinus className="h-3.5 w-3.5" />
														{isSelf ? "Leave organization" : "Remove member"}
													</DropdownMenuItem>
												)}
											</DropdownMenuGroup>
										</DropdownMenuContent>
									</DropdownMenu>
								)}
							</div>
						);
					})}
				</div>
			</CardContent>
		</Card>
	);
}

function InvitationsTab({
	org,
	currentRole,
	onOrgUpdated,
}: {
	org: FullOrg;
	currentRole: string;
	onOrgUpdated: (updated: Partial<FullOrg>) => void;
}) {
	const [email, setEmail] = useState("");
	const [role, setRole] = useState<"admin" | "member">("member");
	const [inviting, setInviting] = useState(false);

	const canManage = currentRole === "owner" || currentRole === "admin";
	const pending = org.invitations.filter((i) => i.status === "pending");

	async function handleInvite(e: React.FormEvent) {
		e.preventDefault();
		if (!email.trim()) return;
		setInviting(true);
		const { data, error } = await authClient.organization.inviteMember({
			organizationId: org.id,
			email: email.trim(),
			role,
		});
		setInviting(false);
		if (error) {
			sileo.error({ title: "Failed to invite", description: error.message });
			return;
		}
		setEmail("");
		onOrgUpdated({ invitations: [...org.invitations, data as OrgInvitation] });
		sileo.success({ title: `Invite sent to ${email.trim()}` });
	}

	async function handleCancel(invitationId: string) {
		const { error } = await authClient.organization.cancelInvitation({ invitationId });
		if (error) {
			sileo.error({ title: "Failed to cancel invite", description: error.message });
			return;
		}
		onOrgUpdated({
			invitations: org.invitations.filter((i) => i.id !== invitationId),
		});
		sileo.success({ title: "Invitation cancelled" });
	}

	return (
		<div className="space-y-4">
			{canManage && (
				<Card size="sm">
					<CardHeader>
						<CardTitle>Invite Member</CardTitle>
					</CardHeader>
					<CardContent>
						<form className="flex gap-2" onSubmit={handleInvite}>
							<Input
								className="flex-1"
								placeholder="Email address"
								type="email"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
							/>
							<select
								className="rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
								value={role}
								onChange={(e) => setRole(e.target.value as "admin" | "member")}
							>
								<option value="member">Member</option>
								<option value="admin">Admin</option>
							</select>
							<Button disabled={!email.trim() || inviting} size="sm" type="submit">
								<UserPlus className="h-3.5 w-3.5" />
								{inviting ? "Sending…" : "Invite"}
							</Button>
						</form>
					</CardContent>
				</Card>
			)}

			<Card size="sm">
				<CardHeader>
					<CardTitle>Pending Invitations ({pending.length})</CardTitle>
				</CardHeader>
				<CardContent>
					{pending.length === 0 ? (
						<p className="text-sm text-muted-foreground">No pending invitations.</p>
					) : (
						<div className="divide-y divide-border/50">
							{pending.map((invite) => (
								<div className="flex items-center gap-3 py-3 first:pt-0 last:pb-0" key={invite.id}>
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-medium">{invite.email}</p>
										<p className="text-xs text-muted-foreground capitalize">{invite.role}</p>
									</div>
									{canManage && (
										<Button
											size="sm"
											variant="ghost"
											className="text-muted-foreground hover:text-destructive"
											onClick={() => handleCancel(invite.id)}
										>
											Cancel
										</Button>
									)}
								</div>
							))}
						</div>
					)}
				</CardContent>
			</Card>
		</div>
	);
}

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
