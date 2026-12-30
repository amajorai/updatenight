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
