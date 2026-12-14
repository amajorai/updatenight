"use client";

import { useEffect, useState } from "react";

/** Renders nothing, then throws once it is on screen, so app/error.tsx shows. */
export function ThrowAfterMount() {
	const [mounted, setMounted] = useState(false);
	useEffect(() => {
		setMounted(true);
	}, []);
	if (mounted) {
		throw new Error("Test error from /debug/error");
	}
	return null;
}
