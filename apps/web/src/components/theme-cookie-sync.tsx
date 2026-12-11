"use client";

import { themeCookie } from "@updatenight/ui/lib/theme-cookie";
import { useTheme } from "next-themes";
import { useEffect } from "react";

/**
 * Copies the chosen theme into a cookie on the parent domain, so the docs
 * site opens in the same theme (packages/ui/src/lib/theme-cookie.ts). It runs on every
 * visit as well as on every change, so an earlier choice reaches the docs
 * too.
 */
export function ThemeCookieSync() {
	const { theme } = useTheme();

	useEffect(() => {
		if (!theme) {
			return;
		}
		const cookie = themeCookie(
			theme,
			window.location.hostname,
			window.location.protocol === "https:"
		);
		if (cookie) {
			// biome-ignore lint/suspicious/noDocumentCookie: one small cookie; the Cookie Store API is missing in older Safari
			document.cookie = cookie;
		}
	}, [theme]);

	return null;
}
