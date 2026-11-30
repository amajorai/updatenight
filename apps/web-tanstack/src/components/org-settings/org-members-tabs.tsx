import { useNavigate } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { MoreHorizontal, UserMinus, UserPlus } from "lucide-react";
import { useState } from "react";
import { sileo } from "sileo";
import { authClient } from "@/lib/auth-client";
import { type FullOrg, type OrgInvitation, type OrgMember, RoleBadge } from "./org-shared";

export function MembersTab({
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

export function InvitationsTab({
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
