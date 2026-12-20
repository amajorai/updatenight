"use client";

import { startScrollFades } from "@updatenight/ui/lib/scroll-fade";
import { useEffect } from "react";

/**
 * Mount once, at the root of the app: every box on the page that scrolls
 * then fades at the edges where more content lies (lib/scroll-fade.ts,
 * styles/scroll-fade.css). Renders nothing.
 */
export function ScrollFades() {
	useEffect(() => startScrollFades(document), []);
	return null;
}
