"use client";

import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

/** The first letter of a name, whole even when it is an emoji. */
function letterOf(name: string): string {
	return [...name.trim()][0]?.toUpperCase() ?? "?";
}

/**
 * The first letter of a name in the shape of the avatar. It is drawn as an
 * SVG, so the letter grows with whatever size the class name gives it. The
 * grey stands out on a page and on a grey card, and hides an avatar behind it.
 */
export function AvatarLetter({
	className,
	name,
}: {
	className?: string;
	name: string;
}) {
	return (
		<svg
			aria-label={name}
			className={cn(
				"rounded-full bg-[color-mix(in_oklab,var(--foreground)_12%,var(--background))] fill-foreground font-medium",
				className
			)}
			role="img"
			viewBox="0 0 24 24"
		>
			<text
				dominantBaseline="central"
				fontSize="11"
				textAnchor="middle"
				x="12"
				y="12"
			>
				{letterOf(name)}
			</text>
		</svg>
	);
}

/**
 * Round user avatar, DiceBear when the user has no image and the first letter
 * of the name when the picture does not load. A rounded-* class in `className`
 * replaces the round shape, as for the square tile on the profile.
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
	const [failed, setFailed] = useState<string | null>(null);
	const picture = useRef<HTMLImageElement>(null);
	// A picture that failed before the page came alive never fires onError.
	useEffect(() => {
		const node = picture.current;
		if (node?.complete && node.naturalWidth === 0) {
			setFailed(src);
		}
	}, [src]);

	if (failed === src) {
		return <AvatarLetter className={className} name={name ?? "User"} />;
	}
	return (
		// biome-ignore lint/correctness/useImageSize lint/a11y/noNoninteractiveElementInteractions: the size comes from className; onError only swaps in the letter
		<img
			alt={name ?? "User"}
			className={cn("rounded-full object-cover", className)}
			onError={() => setFailed(src)}
			ref={picture}
			src={src}
		/>
	);
}
