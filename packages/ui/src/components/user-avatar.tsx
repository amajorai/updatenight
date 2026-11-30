import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";

/** Round user avatar, DiceBear when the user has no image. */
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
		// biome-ignore lint/performance/noImgElement: external/dynamic avatar URL
		// biome-ignore lint/correctness/useImageSize: size controlled via className prop
		<img
			alt={name ?? "User"}
			className={`${className} rounded-full object-cover`}
			src={src}
		/>
	);
}
