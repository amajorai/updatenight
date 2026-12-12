"use client";

import { Button } from "@updatenight/ui/components/button";
import { Separator } from "@updatenight/ui/components/separator";
import { CENTERED_PAGE_FRAME } from "@updatenight/ui/lib/site-nav";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";

/** Props of the link to the other auth page; each app renders its own router link. */
export interface AuthSwitchLinkProps {
	children: ReactNode;
	className: string;
}

/** What each app passes to the shared sign in and sign up forms. */
export interface AuthFormFrameProps {
	/** Another way in (for example a GitHub button), drawn below an OR line. */
	alternative?: ReactNode;
	/** A short line under the form (for example a "Forgot password?" link). */
	footnote?: ReactNode;
	/** The page title block; each app has its own page header. */
	header: ReactNode;
	/** Shown above the form (for example a connection notice). */
	notice?: ReactNode;
	/** False disables submitting. Defaults to true. */
	online?: boolean;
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
	// The spinner waits where the form will be, so nothing jumps when it comes.
	if (pending) {
		return (
			<div className={CENTERED_PAGE_FRAME}>
				<Loader2 className="animate-spin" />
			</div>
		);
	}

	return (
		<div className={CENTERED_PAGE_FRAME}>
			<div className="w-full max-w-md">
				<div className="mb-6">{header}</div>

				{notice}

				<form
					className="space-y-3"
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

				{alternative ? (
					<>
						<div className="my-5 flex items-center gap-3 text-muted-foreground text-xs">
							<Separator aria-hidden="true" className="flex-1" />
							<span>OR</span>
							<Separator aria-hidden="true" className="flex-1" />
						</div>
						{alternative}
					</>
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
