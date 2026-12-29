"use client";

import dynamic from "next/dynamic";

/**
 * PictureSkeleton for components that are part of many pages: Skullet comes
 * only once a picture is really being waited for.
 */
export const LazyPictureSkeleton = dynamic(
	() => import("./content-skeleton").then((module) => module.PictureSkeleton),
	{ ssr: false }
);
