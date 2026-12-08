"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Image from "next/image";
import { type ReactNode, useState } from "react";

/**
 * The picture of a pick, filling its frame. Pictures of an issue come from
 * other sites and can go away after it is sent; then `fallback` (the name
 * tile the cards use) takes its place instead of an empty frame.
 */
export function PickImage({
	className,
	fallback,
	priority,
	sizes,
	src,
}: {
	className?: string;
	fallback: ReactNode;
	priority?: boolean;
	sizes: string;
	src: string;
}) {
	const [failed, setFailed] = useState(false);
	if (failed) {
		return fallback;
	}
	return (
		<Image
			alt=""
			className={cn("object-cover", className)}
			fill
			onError={() => setFailed(true)}
			priority={priority}
			sizes={sizes}
			src={src}
		/>
	);
}
