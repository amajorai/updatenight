"use client";

import type { IssueBanner as Banner } from "@updatenight/types/newsletter";
import { cn } from "@updatenight/ui/lib/utils";
import Image from "next/image";
import { useState } from "react";

/**
 * The banner of an issue in its own shape, or nothing when the issue has
 * none or the file does not load. `first` is for the one on top of a page.
 */
export function IssueBanner({
	alt,
	banner,
	className,
	first = false,
	sizes,
}: {
	/** Empty where the words beside it say the same. */
	alt?: string;
	banner: Banner | undefined;
	className?: string;
	first?: boolean;
	sizes: string;
}) {
	const [failed, setFailed] = useState(false);
	if (!banner || failed) {
		return null;
	}
	return (
		<Image
			alt={alt ?? banner.alt}
			className={cn("h-auto w-full bg-frame", className)}
			fetchPriority={first ? "high" : undefined}
			height={banner.height}
			onError={() => setFailed(true)}
			priority={first}
			sizes={sizes}
			src={banner.url}
			width={banner.width}
		/>
	);
}
