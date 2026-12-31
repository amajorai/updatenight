"use client";

import type { BrandLogoComponent } from "@updatenight/ui/components/entry-meta";
import Image from "next/image";
import type { ComponentProps } from "react";
import { useFailedPictures } from "@/src/components/use-failed-pictures";

/** The small logo in front of a publisher's name; the name stands alone when the file fails. */
export function BrandLogo({
	alt,
	src,
	...props
}: ComponentProps<BrandLogoComponent>) {
	const { usable, watch } = useFailedPictures();
	return usable(src) ? <Image alt={alt} {...props} {...watch(src)} /> : null;
}
