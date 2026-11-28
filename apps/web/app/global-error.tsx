"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { GeistSans } from "geist/font/sans";
import { HOME_HREF } from "@/src/lib/nav";
import "./globals.css";

/** Replaces the root layout when it fails, so it renders its own html. */
export default function GlobalError({ reset }: { reset: () => void }) {
	return (
		<html className={GeistSans.variable} lang="en">
			<body className="bg-background text-foreground antialiased">
				<div
					className="mx-auto flex min-h-svh w-full max-w-3xl flex-col items-center justify-center gap-4 px-4 text-center"
					role="alert"
				>
					<p className="font-medium text-foreground/45 text-xs uppercase tracking-wider">
						Update Night
					</p>
					<h1 className="font-medium text-lg tracking-tight">
						Something went wrong
					</h1>
					<p className="max-w-sm text-muted-foreground text-sm leading-relaxed">
						The site could not load. Try again in a moment.
					</p>
					<div className="flex gap-2">
						<Button onClick={reset} size="sm" type="button">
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
				</div>
			</body>
		</html>
	);
}
