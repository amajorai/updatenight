"use client";

import { Button } from "@updatenight/ui/components/button";
import { Separator } from "@updatenight/ui/components/separator";
import { CENTERED_PAGE_FRAME } from "@updatenight/ui/lib/site-nav";
import { Loader2 } from "lucide-react";
import { createContext, type ReactNode, useContext } from "react";

/** Where an auth form sits: its frame, and what holds its title block. */
export interface AuthFormFrame {
	/** Class of the frame around the form. */
	frame: string;
	/** Wraps the title block; by default a plain block with room under it. */
	renderHeader?: (header: ReactNode) => ReactNode;
}

/**
 * The frame the auth forms sit in: the middle of the page by default. A
 * dialog that shows the same form gives its own, so the form takes the
 * dialog's size instead of the page's height, and its title can stay pinned.
 */
export const AuthFormFrameContext = createContext<AuthFormFrame>({
	frame: CENTERED_PAGE_FRAME,
});

/** Props of the link to the other auth page; each app renders its own router link. */
export interface AuthSwitchLinkProps {
	children: ReactNode;
	className: string;
}

/** What each app passes to the shared sign in and sign up forms. */
export interface AuthFormFrameProps {
	/** A quicker way in (for example a GitHub button), above the form and an OR line. */
	alternative?: ReactNode;
	/** A short line under the form (for example a "Forgot password?" link). */
	footnote?: ReactNode;
	/** The page title block; each app has its own page header. */
	header: ReactNode;
	/** Shown above the form (for example a connection notice). */
	notice?: ReactNode;
	/** False disables submitting. Defaults to true. */
	online?: boolean;
	/** Runs at each change of a field, so an app can tell a form was begun. */
	onStart?: () => void;
	/** True while the session or the page is still loading: shows a spinner. */
	pending: boolean;
	renderSwitchLink: (props: AuthSwitchLinkProps) => ReactNode;
}

/**
 * Page frame of the sign in and sign up forms: the site's one page frame,
 * with the form in the middle of the page, both ways, at a reading width.
 */
export function AuthFormLayout({
	alternative,
	children,
	footnote,
	header,
	notice,
	onStart,
	onSubmit,
	pending,
	renderSwitchLink,
	switchLabel,
	switchPrompt,
}: Omit<AuthFormFrameProps, "online"> & {
	children: ReactNode;
	onSubmit: () => void;
	switchLabel: string;
	switchPrompt: string;
}) {
	const { frame, renderHeader } = useContext(AuthFormFrameContext);
	// The spinner waits where the form will be, so nothing jumps when it comes.
	if (pending) {
		return (
			<div className={frame}>
				<Loader2 className="animate-spin" />
			</div>
		);
	}

	return (
		<div className={frame}>
			<div className="w-full max-w-md">
				{renderHeader ? (
					renderHeader(header)
				) : (
					<div className="mb-6">{header}</div>
				)}

				{notice}

				{alternative ? (
					<>
						{alternative}
						<div className="my-5 flex items-center gap-3 text-muted-foreground text-xs">
							<Separator aria-hidden="true" className="flex-1" />
							<span>OR</span>
							<Separator aria-hidden="true" className="flex-1" />
						</div>
					</>
				) : null}

				<form
					className="space-y-3"
					onChange={onStart}
					onSubmit={(e) => {
						e.preventDefault();
						e.stopPropagation();
						onSubmit();
					}}
				>
					{children}
				</form>

				{footnote ? (
					<div className="mt-3 text-right text-sm">{footnote}</div>
				) : null}

				<div className="mt-4 text-center text-sm">
					<span className="text-muted-foreground">{switchPrompt} </span>
					{renderSwitchLink({
						children: switchLabel,
						className: "text-primary underline-offset-4 hover:underline",
					})}
				</div>
			</div>
		</div>
	);
}

/** Full width submit button that shows a busy label while submitting. */
export function AuthSubmitButton({
	busyLabel,
	disabled,
	label,
	submitting,
}: {
	busyLabel: string;
	disabled: boolean;
	label: string;
	submitting: boolean;
}) {
	return (
		<Button className="w-full" disabled={disabled} size="xl" type="submit">
			{submitting ? busyLabel : label}
		</Button>
	);
}
