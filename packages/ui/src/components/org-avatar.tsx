import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";

/** Small square org logo for menus, DiceBear when the org has no logo. */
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
	const src = logo ?? getDiceBearUrl(name);
	// biome-ignore lint/performance/noImgElement: external/dynamic avatar URL
	// biome-ignore lint/correctness/useImageSize: size controlled via className
	return <img alt={name} className={`${dim} rounded object-cover`} src={src} />;
}
