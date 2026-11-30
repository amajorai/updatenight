// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UserRow {
	id: string;
	email: string;
	name: string;
	username?: string;
	image?: string | null;
	role: string;
	banned: boolean;
	banReason?: string | null;
	banExpires?: string | null;
	createdAt: string;
}

export interface SessionRow {
	id: string;
	token: string;
	ipAddress?: string | null;
	userAgent?: string | null;
	expiresAt: string;
	createdAt: string;
}
