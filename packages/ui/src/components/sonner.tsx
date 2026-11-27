"use client";

import { useTheme } from "next-themes";
import { Toaster as SonnerToaster } from "sonner";

const Toaster = () => {
	const { resolvedTheme } = useTheme();
	return (
		<SonnerToaster
			// Keep phone toasts above the bottom navigation bar of the web app.
			mobileOffset={{
				bottom: "calc(4.5rem + env(safe-area-inset-bottom, 0px))",
			}}
			position="bottom-right"
			theme={resolvedTheme === "dark" ? "dark" : "light"}
		/>
	);
};

export { Toaster };
