"use client";

import {
	DropDrawerItem,
	DropDrawerSeparator,
} from "@updatenight/ui/components/drop-drawer";
import { USER_ROLES, type UserRow } from "@updatenight/ui/lib/admin/users";
import {
	KeyRoundIcon,
	MonitorIcon,
	ShieldIcon,
	ShieldOffIcon,
	TrashIcon,
	UserIcon,
	UserXIcon,
} from "lucide-react";

export interface UserRowActions {
	ban: (user: UserRow) => void;
	impersonate: (userId: string) => void;
	openSessions: (user: UserRow) => void;
	remove: (user: UserRow) => void;
	/** Left out by an app that has no two-step sign-in. */
	resetTwoStep?: (user: UserRow) => void;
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
				<DropDrawerItem
					disabled={row.role === role}
					key={role}
					onClick={() => actions.setRole(row, role)}
				>
					<ShieldIcon className="mr-2 size-3.5" />
					Set role to {role}
				</DropDrawerItem>
			))}
			<DropDrawerSeparator />
			{row.banned ? (
				<DropDrawerItem onClick={() => actions.unban(row.id)}>
					<UserXIcon className="mr-2 size-3.5" />
					Unban
				</DropDrawerItem>
			) : (
				<DropDrawerItem onClick={() => actions.ban(row)}>
					<UserXIcon className="mr-2 size-3.5" />
					Ban user
				</DropDrawerItem>
			)}
			<DropDrawerItem onClick={() => actions.revokeAllSessions(row.id)}>
				<KeyRoundIcon className="mr-2 size-3.5" />
				Revoke all sessions
			</DropDrawerItem>
			<DropDrawerItem onClick={() => actions.openSessions(row)}>
				<MonitorIcon className="mr-2 size-3.5" />
				View sessions
			</DropDrawerItem>
			{actions.resetTwoStep && (
				<DropDrawerItem onClick={() => actions.resetTwoStep?.(row)}>
					<ShieldOffIcon className="mr-2 size-3.5" />
					Reset two-step sign-in
				</DropDrawerItem>
			)}
			<DropDrawerItem onClick={() => actions.impersonate(row.id)}>
				<UserIcon className="mr-2 size-3.5" />
				Impersonate
			</DropDrawerItem>
			<DropDrawerSeparator />
			<DropDrawerItem onClick={() => actions.remove(row)} variant="destructive">
				<TrashIcon className="mr-2 size-3.5" />
				Delete user
			</DropDrawerItem>
			<DropDrawerSeparator />
		</>
	);
}
