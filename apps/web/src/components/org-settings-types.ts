export interface OrgMember {
	id: string;
	role: "owner" | "admin" | "member";
	user: { id: string; name: string; email: string; image?: string | null };
	userId: string;
}

export interface OrgInvitation {
	email: string;
	expiresAt: string | Date;
	id: string;
	inviterId?: string;
	role: string;
	status: string;
}

export interface FullOrg {
	id: string;
	invitations: OrgInvitation[];
	logo?: string | null;
	members: OrgMember[];
	name: string;
	slug: string;
}
