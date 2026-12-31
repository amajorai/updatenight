export type TeamRole = "owner" | "admin" | "member";

/**
 * The roles a person with `ownRole` may give another member who has `role`
 * now. Only an owner makes somebody an owner, and the role of an owner is not
 * changed here. The server checks the same.
 */
export function rolesToGive(ownRole: string, role: string): TeamRole[] {
	if (role === "owner") {
		return [];
	}
	let roles: TeamRole[] = [];
	if (ownRole === "owner") {
		roles = ["owner", "admin", "member"];
	} else if (ownRole === "admin") {
		roles = ["admin", "member"];
	}
	return roles.filter((one) => one !== role);
}

/** What a person reads before they leave a team or take somebody off it. */
export function removalQuestion(
	name: string,
	isSelf: boolean
): { actionLabel: string; description: string; title: string } {
	return isSelf
		? {
				actionLabel: "Leave team",
				description:
					"You lose its private tools, jobs and settings at once. You can only come back when somebody on the team invites you again.",
				title: "Leave this publisher team?",
			}
		: {
				actionLabel: "Remove member",
				description:
					"They lose access to the team at once, and invitations they sent stop working. You can invite them again later.",
				title: `Remove ${name} from the team?`,
			};
}
