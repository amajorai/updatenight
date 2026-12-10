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
			// Keep toasts above the web app's bottom bar and its raised home button:
			// 59px of bar, 19px of button above it and an 8px gap, plus the bar's
			// own bottom padding. toast.css uses the same lift up to 1023px wide.
			mobileOffset={{
				bottom:
					"calc(86px + max(14px, env(safe-area-inset-bottom, 0px)) + var(--un-reply-lift, 0px))",
			}}
			// While a floating reply box is on screen (the web app sets
			// --un-reply-lift), toasts stand above it.
			offset={{ bottom: "calc(24px + var(--un-reply-lift, 0px))" }}
			position="bottom-right"
			theme={resolvedTheme === "dark" ? "dark" : "light"}
		/>
	);
};

export { Toaster };
