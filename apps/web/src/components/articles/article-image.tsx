"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Image from "next/image";
import { type ReactNode, useState } from "react";

/*
 * The pictures of an article are links to other sites. They go through the
 * image service of this site, so a reader's browser never asks the other site
 * for them. A picture that is gone leaves no empty frame behind.
 */

/** The wide picture at the top of an article and of its card. */
export function ArticleCover({
	className,
	fallback = null,
	priority,
	sizes,
	src,
}: {
	className?: string;
	/** Shown in its place when it does not load. */
	fallback?: ReactNode;
	priority?: boolean;
	sizes: string;
	src: string;
}) {
	// The address that failed, so another one gets its own chance.
	const [failed, setFailed] = useState<string | null>(null);
	if (failed === src) {
		return fallback;
	}
	return (
		<div
			className={cn(
				"relative aspect-[2/1] overflow-hidden bg-frame",
				className
			)}
			data-article-cover=""
		>
			<Image
				alt=""
				className="object-cover"
				fill
				onError={() => setFailed(src)}
				priority={priority}
				sizes={sizes}
				src={src}
			/>
		</div>
	);
}

const PICTURE_WIDTH = 1360;
const PICTURE_HEIGHT = 765;

/** A picture between the paragraphs, as wide as the text. */
export function ArticlePicture({ alt, src }: { alt: string; src: string }) {
	const [failed, setFailed] = useState<string | null>(null);
	if (failed === src) {
		return (
			<p className="rounded-2xl bg-frame px-4 py-3 text-[14px] text-foreground/60">
				{alt ? `This picture did not load: ${alt}` : "A picture did not load."}
			</p>
		);
	}
	return (
		<Image
			alt={alt}
			className="h-auto max-h-[85vh] w-full rounded-2xl bg-frame object-contain"
			height={PICTURE_HEIGHT}
			onError={() => setFailed(src)}
			sizes="(min-width: 768px) 680px, 100vw"
			src={src}
			width={PICTURE_WIDTH}
		/>
	);
}
