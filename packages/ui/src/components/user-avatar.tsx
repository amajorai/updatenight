import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { cn } from "@updatenight/ui/lib/utils";

/**
 * Round user avatar, DiceBear when the user has no image. A rounded-* class in
 * `className` replaces the round shape, as for the square tile on the profile.
 */
export function UserAvatar({
	name,
	image,
	className = "h-7 w-7",
}: {
	name?: string | null;
	image?: string | null;
	className?: string;
}) {
	const src = image ?? getDiceBearUrl(name ?? "user");
	return (
		// biome-ignore lint/correctness/useImageSize: size controlled via className prop
		<img
			alt={name ?? "User"}
			className={cn("rounded-full object-cover", className)}
			src={src}
		/>
	);
}
