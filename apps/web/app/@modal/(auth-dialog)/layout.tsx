import type { ReactNode } from "react";
import { AuthDialog } from "@/src/components/auth-dialog";

/**
 * Sign in, sign up and the password pages opened from a link in the app: one
 * dialog over the page, so moving between the forms keeps it open.
 */
export default function AuthDialogLayout({
	children,
}: {
	children: ReactNode;
}) {
	return <AuthDialog>{children}</AuthDialog>;
}
