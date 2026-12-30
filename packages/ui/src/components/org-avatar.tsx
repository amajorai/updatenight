import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";

/**
 * Small square org logo for menus: DiceBear when the org has no logo, the first
 * letter of its name when the logo does not load.
 */
export function OrgAvatar({
	name,
	logo,
	size = "sm",
}: {
	name: string;
	logo?: string | null;
	size?: "sm" | "xs";
}) {
	const dim = size === "xs" ? "h-4 w-4" : "h-5 w-5";
	return <UserAvatar className={cn(dim, "rounded")} image={logo} name={name} />;
}
