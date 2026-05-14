"use client";

import { useTheme } from "next-themes";
import { Toaster as SileoToaster } from "sileo";

const Toaster = () => {
	const { resolvedTheme } = useTheme();
	return (
		<SileoToaster
			position="bottom-right"
			theme={(resolvedTheme as "light" | "dark") ?? "dark"}
		/>
	);
};

export { Toaster };
