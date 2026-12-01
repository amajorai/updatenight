"use client";

import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { USER_ROLES, type UserRow } from "@updatenight/ui/lib/admin/users";
import {
	KeyRoundIcon,
	MonitorIcon,
	ShieldIcon,
	TrashIcon,
	UserIcon,
	UserXIcon,
} from "lucide-react";

export interface UserRowActions {
	ban: (user: UserRow) => void;
	impersonate: (userId: string) => void;
	openSessions: (user: UserRow) => void;
	remove: (user: UserRow) => void;
	revokeAllSessions: (userId: string) => void;
	setRole: (user: UserRow, role: string) => void;
	unban: (userId: string) => void;
}

/** Row actions added to the users grid context menu. */
export function UserRowMenuItems({
	actions,
	row,
}: {
	actions: UserRowActions;
	row: UserRow;
}) {
	return (
		<>
			{USER_ROLES.map((role) => (
				<DropdownMenuItem
					disabled={row.role === role}
					key={role}
					onClick={() => actions.setRole(row, role)}
				>
					<ShieldIcon className="mr-2 size-3.5" />
					Set role to {role}
				</DropdownMenuItem>
			))}
			<DropdownMenuSeparator />
			{row.banned ? (
				<DropdownMenuItem onClick={() => actions.unban(row.id)}>
					<UserXIcon className="mr-2 size-3.5" />
					Unban
				</DropdownMenuItem>
			) : (
				<DropdownMenuItem onClick={() => actions.ban(row)}>
					<UserXIcon className="mr-2 size-3.5" />
					Ban user
				</DropdownMenuItem>
			)}
			<DropdownMenuItem onClick={() => actions.revokeAllSessions(row.id)}>
				<KeyRoundIcon className="mr-2 size-3.5" />
				Revoke all sessions
			</DropdownMenuItem>
			<DropdownMenuItem onClick={() => actions.openSessions(row)}>
				<MonitorIcon className="mr-2 size-3.5" />
				View sessions
			</DropdownMenuItem>
			<DropdownMenuItem onClick={() => actions.impersonate(row.id)}>
				<UserIcon className="mr-2 size-3.5" />
				Impersonate
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem
				onClick={() => actions.remove(row)}
				variant="destructive"
			>
				<TrashIcon className="mr-2 size-3.5" />
				Delete user
			</DropdownMenuItem>
			<DropdownMenuSeparator />
		</>
	);
}
