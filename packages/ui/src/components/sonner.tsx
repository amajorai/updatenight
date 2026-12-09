"use client";

import { Spinner } from "@updatenight/ui/components/spinner";
import { CheckIcon, InfoIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as SonnerToaster } from "sonner";

// The site's line icons and spinner, drawn inside the round state chip that
// toast.css gives each toast (see packages/ui/src/styles/toast.css).
const TOAST_ICONS = {
	error: <XIcon strokeWidth={2.5} />,
	info: <InfoIcon strokeWidth={2.25} />,
	loading: <Spinner />,
	success: <CheckIcon strokeWidth={2.5} />,
	warning: <TriangleAlertIcon strokeWidth={2.25} />,
};

const Toaster = () => {
	const { resolvedTheme } = useTheme();
	return (
		<SonnerToaster
			icons={TOAST_ICONS}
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
