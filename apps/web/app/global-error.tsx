"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Toaster } from "@updatenight/ui/components/sonner";
import { GeistSans } from "geist/font/sans";
import { LoadingAgain, useCutPage } from "@/src/components/cut-page";
import { ErrorId, useErrorReport } from "@/src/components/trace/error-id";
import { HOME_HREF } from "@/src/lib/nav";
import "./globals.css";

/** Replaces the root layout when it fails, so it renders its own html. */
export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	// Sent to the API with this id, which the screen shows to copy.
	const errorId = useErrorReport(error, "global-boundary");
	const { loadingAgain, retry } = useCutPage(error, reset);
	if (loadingAgain) {
		return (
			<html className={GeistSans.variable} lang="en">
				<body className="bg-background text-foreground antialiased">
					<LoadingAgain />
				</body>
			</html>
		);
	}
	return (
		<html className={GeistSans.variable} lang="en">
			<body className="bg-background text-foreground antialiased">
				<div
					className="mx-auto flex min-h-svh w-full max-w-3xl flex-col items-center justify-center gap-4 px-4 text-center"
					role="alert"
				>
					<p className="font-medium text-foreground/60 text-xs uppercase tracking-wider">
						Update Night
					</p>
					<h1 className="font-medium text-lg tracking-tight">
						Something went wrong
					</h1>
					<p className="max-w-sm text-muted-foreground text-sm leading-relaxed">
						The site could not load. Try again in a moment.
					</p>
					<div className="flex gap-2">
						<Button onClick={retry} size="sm" type="button">
							Retry
						</Button>
						{/* A full reload, not a client navigation: the root layout failed. */}
						<a
							className={buttonVariants({ size: "sm", variant: "ghost" })}
							href={HOME_HREF}
						>
							Go to the home page
						</a>
					</div>
					<ErrorId id={errorId} />
				</div>
				{/* Says so when the browser refuses to copy the id. */}
				<Toaster />
			</body>
		</html>
	);
}
