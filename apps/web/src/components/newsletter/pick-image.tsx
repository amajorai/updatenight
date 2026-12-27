"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Image from "next/image";
import { type ReactNode, useState } from "react";

/**
 * A picture that fills its frame. The files come from many places and can go
 * away or turn out not to be a picture; then `fallback` (the name tile the
 * cards use) takes its place instead of an empty frame.
 */
export function PickImage({
	className,
	fallback,
	fetchPriority,
	priority,
	sizes,
	src,
}: {
	className?: string;
	fallback: ReactNode;
	fetchPriority?: "high";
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
			fetchPriority={fetchPriority}
			fill
			onError={() => setFailed(true)}
			priority={priority}
			sizes={sizes}
			src={src}
		/>
	);
}
