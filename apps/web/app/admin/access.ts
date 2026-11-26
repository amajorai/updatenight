export function canAccessAdmin(role: string | null | undefined): boolean {
	return role === "admin";
}
