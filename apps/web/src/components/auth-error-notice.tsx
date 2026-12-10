"use client";

import { useSearchParams } from "next/navigation";
import { authRedirectError, PROVIDER_PARAM } from "@/src/lib/auth-errors";

/**
 * Says in plain words why a GitHub or Google sign-in came back without
 * signing in, or why a sign-in method was not connected. The auth server
 * sends the reason in ?error to the page the attempt started from.
 */
export function AuthErrorNotice({ className }: { className?: string }) {
	const params = useSearchParams();
	const message = authRedirectError(
		params.get("error"),
		params.get(PROVIDER_PARAM)
	);
	if (!message) {
		return null;
	}
	return <AuthErrorPanel className={className} message={message} />;
}

export function AuthErrorPanel({
	className = "mb-3",
	message,
}: {
	className?: string;
	message: string;
}) {
	return (
		<div
			className={`${className} rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 text-xs dark:text-amber-200`}
			data-testid="auth-error-notice"
			role="alert"
		>
			{message}
		</div>
	);
}
