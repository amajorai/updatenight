"use client";

import {
	type AuthFormFrame,
	AuthFormFrameContext,
} from "@updatenight/ui/components/auth-form-layout";
import {
	Credenza,
	CredenzaContent,
	CredenzaHeader,
} from "@updatenight/ui/components/credenza";
import Link from "next/link";
import { useRouter, useSelectedLayoutSegments } from "next/navigation";
import { createContext, type ReactNode, useContext } from "react";
import {
	AUTH_DIALOG_LABELS,
	authDialogPage,
	closeAuthDialogOnOpenChange,
} from "@/src/lib/auth-dialog-route";

/** True inside the sign in, sign up and password dialogs. */
export const AuthDialogContext = createContext(false);

/** True when the form is in the dialog, not on its full page. */
export function useInAuthDialog(): boolean {
	return useContext(AuthDialogContext);
}

/**
 * In the dialog the form takes the dialog's size, not the page's middle. Its
 * title is the dialog's header: on a phone it stays pinned at the top of the
 * drawer while the form scrolls under it, and on a wider screen it leaves
 * room for the close button.
 */
export const AUTH_DIALOG_FORM_FRAME: AuthFormFrame = {
	frame: "flex w-full items-center justify-center",
	renderHeader: (header) => (
		<CredenzaHeader
			className="mb-4 sm:mb-6 sm:pr-10"
			data-testid="auth-dialog-header"
		>
			{header}
		</CredenzaHeader>
	),
};

/**
 * A sign in, sign up or password page opened by a link in the app: the same
 * form as the full page, in a dialog over the page the visitor was on (a
 * drawer from the bottom on phones, at most half the screen, with the form
 * scrolling inside). Escape, the backdrop, the close button and Back all
 * return to that page. It wraps the forms in one layout, so moving between
 * them changes the form, not the dialog.
 */
export function AuthDialog({ children }: { children: ReactNode }) {
	const router = useRouter();
	const page = authDialogPage(useSelectedLayoutSegments());
	return (
		<AuthDialogContext.Provider value={true}>
			<AuthFormFrameContext.Provider value={AUTH_DIALOG_FORM_FRAME}>
				<Credenza
					backStep={false}
					defaultOpen
					onOpenChange={closeAuthDialogOnOpenChange(() => router.back())}
				>
					<CredenzaContent
						aria-label={AUTH_DIALOG_LABELS[page ?? "login"]}
						className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
						data-testid="auth-dialog"
					>
						{children}
					</CredenzaContent>
				</Credenza>
			</AuthFormFrameContext.Provider>
		</AuthDialogContext.Provider>
	);
}

/**
 * A link from one auth form to another (sign in, sign up, forgot password).
 * In the dialog it replaces the dialog's history entry, so closing still
 * goes back to the page under it. On the full page it loads the other full
 * page, rather than opening it as a dialog over this one.
 */
export function AuthLink({
	children,
	className,
	href,
}: {
	children: ReactNode;
	className?: string;
	href: string;
}) {
	return useInAuthDialog() ? (
		<Link className={className} href={href} replace>
			{children}
		</Link>
	) : (
		<a className={className} href={href}>
			{children}
		</a>
	);
}
