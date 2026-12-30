"use client";

import { AvatarLetter } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

/**
 * The picture of a story's source on its white tile. When it does not load it
 * shows `spare`, and when that fails too the first letter of the name, so a
 * story never shows the browser's broken picture.
 */
export function OutletImage({
	className,
	name,
	size,
	spare,
	src,
}: {
	className?: string;
	name: string;
	size: number;
	/** The site icon, for a logo that is gone. */
	spare?: string;
	src: string;
}) {
	const [failed, setFailed] = useState<string[]>([]);
	const picture = useRef<HTMLImageElement>(null);
	const shown = [src, spare].find((one) => one && !failed.includes(one));

	// A picture that failed before the page came alive never fires onError.
	useEffect(() => {
		const node = picture.current;
		if (shown && node?.complete && node.naturalWidth === 0) {
			setFailed((all) => [...all, shown]);
		}
	}, [shown]);

	if (!shown) {
		return (
			<span
				aria-hidden="true"
				className="inline-flex shrink-0"
				style={{ height: size, width: size }}
			>
				<AvatarLetter className={cn(className, "size-full")} name={name} />
			</span>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: small outlet logo or site icon from another host; onError only swaps in the next picture
		<img
			alt=""
			className={cn("bg-white object-contain", className)}
			height={size}
			loading="lazy"
			onError={() => setFailed((all) => [...all, shown])}
			ref={picture}
			src={shown}
			width={size}
		/>
	);
}
