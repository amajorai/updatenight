interface Invitation {
	expiresAt: string | Date;
	status: string;
}

/**
 * The invitations nobody has answered, and which of them have run out. One
 * that ran out keeps its "pending" status on the server.
 */
export function pendingInvitations<T extends Invitation>(
	invitations: T[],
	now = Date.now()
): { invitation: T; ranOut: boolean }[] {
	return invitations
		.filter(({ status }) => status === "pending")
		.map((invitation) => ({
			invitation,
			ranOut: new Date(invitation.expiresAt).getTime() < now,
		}));
}
