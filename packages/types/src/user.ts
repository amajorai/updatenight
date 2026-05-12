export type Role = "admin" | "editor" | "user";

export type Tier = "free" | "pro" | "studio" | "team" | "lifetime";

export interface User {
	_id: string;
	apiKey?: string;
	createdAt: Date;
	email: string;
	image?: string;
	name?: string;
	role: Role;
	tier: Tier;
	updatedAt: Date;
}
