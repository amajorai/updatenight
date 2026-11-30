import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";

export type OrgMember = {
	id: string;
	userId: string;
	role: "owner" | "admin" | "member";
	user: { id: string; name: string; email: string; image?: string | null };
};

export type OrgInvitation = {
	id: string;
	email: string;
	role: string;
	status: string;
	expiresAt: string | Date;
};

export type FullOrg = {
	id: string;
	name: string;
	slug: string;
	logo?: string | null;
	members: OrgMember[];
	invitations: OrgInvitation[];
};

export function OrgAvatar({ name, logo, size = "md" }: { name: string; logo?: string | null; size?: "sm" | "md" | "lg" }) {
	const dims = { sm: "h-8 w-8", md: "h-14 w-14", lg: "h-16 w-16" };
	return (
		<img
			alt={name}
			className={`${dims[size]} rounded-xl object-cover`}
			src={logo ?? getDiceBearUrl(name)}
		/>
	);
}

export function RoleBadge({ role }: { role: string }) {
	const styles: Record<string, string> = {
		owner: "bg-primary/10 text-primary",
		admin: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
		member: "bg-foreground/5 text-muted-foreground",
	};
	return (
		<span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${styles[role] ?? styles.member}`}>
			{role}
		</span>
	);
}
