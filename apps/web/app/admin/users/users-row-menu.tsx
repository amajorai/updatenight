"use client";

import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import {
	KeyRoundIcon,
	MonitorIcon,
	ShieldIcon,
	TrashIcon,
	UserIcon,
	UserXIcon,
} from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";
import { setRoleAction } from "./actions";
import type { UserRow } from "./users-types";

interface UserRowMenuItemsProps {
	handleImpersonate: (userId: string) => Promise<void>;
	handleOpenSessions: (user: UserRow) => Promise<void>;
	handleRevokeAll: (userId: string) => Promise<void>;
	handleUnban: (userId: string) => Promise<void>;
	invalidate: () => void;
	patchCache: (updater: (prev: UserRow[]) => UserRow[]) => void;
	row: UserRow;
	setBanTarget: Dispatch<SetStateAction<UserRow | null>>;
	setDeleteTarget: Dispatch<SetStateAction<UserRow | null>>;
}

// Row actions added to the users grid context menu
export function UserRowMenuItems({
	handleImpersonate,
	handleOpenSessions,
	handleRevokeAll,
	handleUnban,
	invalidate,
	patchCache,
	row,
	setBanTarget,
	setDeleteTarget,
}: UserRowMenuItemsProps) {
	return (
		<>
			{(["user", "editor", "admin"] as const).map((role) => (
				<DropdownMenuItem
					disabled={row.role === role}
					key={role}
					onClick={async () => {
						patchCache((prev) =>
							prev.map((user) =>
								user.id === row.id ? { ...user, role } : user
							)
						);
						try {
							await setRoleAction(row.id, role);
							toast.success(`Role set to ${role}`);
						} catch (error) {
							invalidate();
							toast.error(
								error instanceof Error ? error.message : "Failed to set role"
							);
						}
					}}
				>
					<ShieldIcon className="mr-2 size-3.5" />
					Set role to {role}
				</DropdownMenuItem>
			))}
			<DropdownMenuSeparator />
			{row.banned ? (
				<DropdownMenuItem onClick={() => handleUnban(row.id)}>
					<UserXIcon className="mr-2 size-3.5" />
					Unban
				</DropdownMenuItem>
			) : (
				<DropdownMenuItem onClick={() => setBanTarget(row)}>
					<UserXIcon className="mr-2 size-3.5" />
					Ban user
				</DropdownMenuItem>
			)}
			<DropdownMenuItem onClick={() => handleRevokeAll(row.id)}>
				<KeyRoundIcon className="mr-2 size-3.5" />
				Revoke all sessions
			</DropdownMenuItem>
			<DropdownMenuItem onClick={() => handleOpenSessions(row)}>
				<MonitorIcon className="mr-2 size-3.5" />
				View sessions
			</DropdownMenuItem>
			<DropdownMenuItem onClick={() => handleImpersonate(row.id)}>
				<UserIcon className="mr-2 size-3.5" />
				Impersonate
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem
				onClick={() => setDeleteTarget(row)}
				variant="destructive"
			>
				<TrashIcon className="mr-2 size-3.5" />
				Delete user
			</DropdownMenuItem>
			<DropdownMenuSeparator />
		</>
	);
}
