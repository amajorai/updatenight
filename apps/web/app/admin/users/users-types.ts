// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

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
