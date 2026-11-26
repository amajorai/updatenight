"use client";

import { useTheme } from "next-themes";
import { Toaster as SonnerToaster } from "sonner";

const Toaster = () => {
	const { resolvedTheme } = useTheme();
	return (
		<SonnerToaster
			position="bottom-right"
			theme={resolvedTheme === "dark" ? "dark" : "light"}
		/>
	);
};

export { Toaster };
