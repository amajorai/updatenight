export interface UserRow {
	banExpires?: string | null;
	banned: boolean;
	banReason?: string | null;
	createdAt: string;
	email: string;
	emailVerified?: boolean;
	id: string;
	image?: string | null;
	name: string;
	role: string;
	username?: string;
}

export interface SessionRow {
	createdAt: string;
	expiresAt: string;
	id: string;
	ipAddress?: string | null;
	token: string;
	userAgent?: string | null;
}

/** The most accounts the server sends for one search, the newest ones. */
export const USERS_LISTED_MAX = 100;

/** How many users the list shows, and that there may be more. */
export function usersShown(total: number): string {
	return total >= USERS_LISTED_MAX
		? `Newest ${total} users. Search to find others.`
		: `${total} ${total === 1 ? "user" : "users"}`;
}

/** The roles an admin can give, in the order the menus list them. */
export const USER_ROLES = ["user", "editor", "admin"] as const;

export interface CreateUserInput {
	email: string;
	name: string;
	password: string;
	role: string;
}

export const EMPTY_CREATE_USER: CreateUserInput = {
	email: "",
	password: "",
	name: "",
	role: "user",
};
