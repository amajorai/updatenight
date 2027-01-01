"use client";

import { useEffect } from "react";
import { watchTouches } from "@/src/lib/touch-gestures";

/**
 * The touch gestures of the whole site on a phone: swipe between tabs and
 * hold a card for its menu (see lib/touch-gestures.ts).
 */
export function TouchGestures() {
	useEffect(watchTouches, []);
	return null;
}
