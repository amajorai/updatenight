"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { MoreHorizontal, UserMinus, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/src/lib/auth-client";
import {
	removalQuestion,
	rolesToGive,
	type TeamRole,
} from "@/src/lib/member-roles";
import { pendingInvitations } from "@/src/lib/pending-invitations";
import { answered } from "@/src/lib/reach";
import type { FullOrg, OrgInvitation, OrgMember } from "./org-settings-types";

function RoleBadge({ role }: { role: string }) {
	const styles: Record<string, string> = {
		owner: "bg-primary/10 text-primary",
		admin: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
		member: "bg-foreground/5 text-muted-foreground",
	};
	return (
		<span
			className={`rounded-full px-2 py-0.5 font-medium text-xs capitalize ${styles[role] ?? styles.member}`}
		>
			{role}
		</span>
	);
}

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
	const router = useRouter();
	const { confirm, dialog } = useConfirm();
	const canManage = currentRole === "owner" || currentRole === "admin";

	// The server takes back what somebody sent who may no longer invite.
	const invitationsWithout = (member: OrgMember) =>
		org.invitations.filter(({ inviterId }) => inviterId !== member.userId);

	async function handleRoleChange(member: OrgMember, role: TeamRole) {
		if (
			role === "owner" &&
			!(await confirm({
				actionLabel: "Make owner",
				description:
					"An owner can do everything you can, and can delete the publisher. You cannot take this back here. You stay an owner too, until you leave.",
				title: `Make ${member.user.name} an owner?`,
			}))
		) {
			return;
		}
		const { error } = await answered(
			authClient.organization.updateMemberRole({
				organizationId: org.id,
				memberId: member.id,
				role,
			})
		);
		if (error) {
			toast.error("Failed to update role", { description: error.message });
			return;
		}
		onOrgUpdated({
			members: org.members.map((m) =>
				m.id === member.id ? { ...m, role } : m
			),
			...(role === "member" && { invitations: invitationsWithout(member) }),
		});
		toast.success("Role updated");
	}

	async function handleRemove(member: OrgMember) {
		const isSelf = member.userId === currentUserId;
		const question = removalQuestion(member.user.name, isSelf);
		if (!(await confirm({ ...question, destructive: true }))) {
			return;
		}
		const action = isSelf
			? authClient.organization.leave({ organizationId: org.id })
			: authClient.organization.removeMember({
					memberIdOrEmail: member.id,
					organizationId: org.id,
				});

		const { error } = await answered<{
			error: { message?: string } | null;
		}>(action);
		if (error) {
			toast.error(
				isSelf ? "Failed to leave the team" : "Failed to remove member",
				{ description: error.message }
			);
			return;
		}

		if (isSelf) {
			await answered(
				authClient.organization.setActive({ organizationId: null })
			);
			router.push("/");
			return;
		}

		onOrgUpdated({
			invitations: invitationsWithout(member),
			members: org.members.filter((m) => m.id !== member.id),
		});
		toast.success("Member removed");
	}

	return (
		<Card className="bg-frame" size="sm">
			<CardHeader>
				<CardTitle>Members ({org.members.length})</CardTitle>
			</CardHeader>
			<CardContent>
				<div className="divide-y divide-border/50">
					{org.members.map((member) => {
						const isSelf = member.userId === currentUserId;
						const roles = isSelf ? [] : rolesToGive(currentRole, member.role);
						const canRemove = (canManage && member.role !== "owner") || isSelf;

						return (
							<div
								className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
								data-hold-menu=""
								key={member.id}
							>
								<UserAvatar
									className="h-8 w-8 shrink-0"
									image={member.user.image}
									name={member.user.name}
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium text-sm">
										{member.user.name}
										{isSelf && (
											<span className="ml-1 font-normal text-muted-foreground">
												(you)
											</span>
										)}
									</p>
									<p className="truncate text-muted-foreground text-xs">
										{member.user.email}
									</p>
								</div>
								<RoleBadge role={member.role} />
								{(roles.length > 0 || canRemove) && (
									<DropDrawer>
										<DropDrawerTrigger
											aria-label={`Actions for ${member.user.name}`}
											className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground"
											data-hold-trigger=""
										>
											<MoreHorizontal className="h-4 w-4" />
										</DropDrawerTrigger>
										<DropDrawerContent align="end">
											<DropDrawerGroup>
												{roles.map((role) => (
													<DropDrawerItem
														afterClose={() => handleRoleChange(member, role)}
														key={role}
													>
														Make {role}
													</DropDrawerItem>
												))}
												{canRemove && (
													<DropDrawerItem
														afterClose={() => handleRemove(member)}
														className="text-destructive focus:text-destructive"
													>
														<UserMinus className="h-3.5 w-3.5" />
														{isSelf ? "Leave publisher team" : "Remove member"}
													</DropDrawerItem>
												)}
											</DropDrawerGroup>
										</DropDrawerContent>
									</DropDrawer>
								)}
							</div>
						);
					})}
				</div>
				{dialog}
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
	const pending = pendingInvitations(org.invitations);
	const open = pending.filter(({ ranOut }) => !ranOut).length;

	async function handleInvite(e: React.FormEvent) {
		e.preventDefault();
		if (!email.trim()) {
			return;
		}
		setInviting(true);
		const { data, error } = await answered(
			authClient.organization.inviteMember({
				organizationId: org.id,
				email: email.trim(),
				role,
			})
		);
		setInviting(false);
		if (error) {
			toast.error("Failed to invite", { description: error.message });
			return;
		}
		setEmail("");
		onOrgUpdated({
			invitations: [...org.invitations, data as OrgInvitation],
		});
		toast.success(`Invite sent to ${email.trim()}`);
	}

	async function handleCancel(invitationId: string) {
		const { error } = await answered(
			authClient.organization.cancelInvitation({ invitationId })
		);
		if (error) {
			toast.error("Failed to cancel invite", { description: error.message });
			return;
		}
		onOrgUpdated({
			invitations: org.invitations.filter((i) => i.id !== invitationId),
		});
		toast.success("Invitation cancelled");
	}

	return (
		<div className="space-y-4">
			{canManage && (
				<Card className="bg-frame" size="sm">
					<CardHeader>
						<CardTitle>Invite Member</CardTitle>
					</CardHeader>
					<CardContent>
						<form className="flex gap-2" onSubmit={handleInvite}>
							<Input
								aria-label="Email address"
								autoComplete="off"
								className="flex-1"
								onChange={(e) => setEmail(e.target.value)}
								placeholder="Email address"
								type="email"
								value={email}
							/>
							<NativeSelect
								aria-label="Invitation role"
								onChange={(e) => setRole(e.target.value as "admin" | "member")}
								value={role}
							>
								<NativeSelectOption value="member">Member</NativeSelectOption>
								<NativeSelectOption value="admin">Admin</NativeSelectOption>
							</NativeSelect>
							<Button
								disabled={!email.trim() || inviting}
								size="sm"
								type="submit"
							>
								<UserPlus className="h-3.5 w-3.5" />
								{inviting ? "Sending…" : "Invite"}
							</Button>
						</form>
					</CardContent>
				</Card>
			)}

			<Card className="bg-frame" size="sm">
				<CardHeader>
					<CardTitle>Pending Invitations ({open})</CardTitle>
				</CardHeader>
				<CardContent>
					{pending.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							No pending invitations.
						</p>
					) : (
						<div className="divide-y divide-border/50">
							{pending.map(({ invitation: invite, ranOut }) => (
								<div
									className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
									key={invite.id}
								>
									<div className="min-w-0 flex-1">
										<p className="truncate font-medium text-sm">
											{invite.email}
										</p>
										<p className="text-muted-foreground text-xs">
											<span className="capitalize">{invite.role}</span>
											{ranOut && " · Has run out, invite them again"}
										</p>
									</div>
									{canManage && (
										<Button
											className="text-muted-foreground hover:text-destructive"
											onClick={() => handleCancel(invite.id)}
											size="sm"
											variant="ghost"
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
