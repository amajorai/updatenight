import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import React, { useEffect } from "react";

const TanStackRouterDevtools = import.meta.env.DEV
	? React.lazy(() =>
			import("@tanstack/react-router-devtools").then((m) => ({
				default: m.TanStackRouterDevtools,
			})),
		)
	: () => null;
import { createMiddleware } from "@tanstack/react-start";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@updatenight/ui/lib/query-client";
import { Toaster } from "@updatenight/ui/components/sonner";
import { TooltipProvider } from "@updatenight/ui/components/tooltip";
import { Toaster as SileoToaster } from "sileo";
import { evlogErrorHandler } from "evlog/nitro/v3";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/react";

import BottomNav from "../components/bottom-nav";
import Header from "../components/header";

import appCss from "../index.css?url";

const queryClient = createQueryClient();

export type RouterAppContext = Record<never, never>;

export const Route = createRootRouteWithContext<RouterAppContext>()({
	server: {
		middleware: [createMiddleware().server(evlogErrorHandler)],
	},

	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "Update Night — AI development directory" },
			{
				name: "description",
				content:
					"The AI development directory. Discover, save, and track tools, agent skills, and MCP servers.",
			},
			{ name: "apple-mobile-web-app-title", content: "Update Night" },
		],
		links: [
			{ rel: "icon", type: "image/png", href: "/favicon-96x96.png", sizes: "96x96" },
			{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
			{ rel: "shortcut icon", href: "/favicon.ico" },
			{ rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
			{ rel: "manifest", href: "/site.webmanifest" },
			{
				rel: "preconnect",
				href: "https://fonts.googleapis.com",
			},
			{
				rel: "preconnect",
				href: "https://fonts.gstatic.com",
				crossOrigin: "anonymous",
			},
			{
				rel: "stylesheet",
				href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
			},
			{ rel: "stylesheet", href: appCss },
		],
	}),

	component: RootDocument,
});

function Footer() {
	return (
		<footer className="w-full">
			<div className="container mx-auto flex max-w-6xl items-center justify-between px-4">
				<nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted-foreground/60">
					<a
						className="transition-colors hover:text-foreground"
						href="https://updatenight.com/newsletter?ref=updatenight"
						rel="noopener noreferrer"
					>
						Newsletter
					</a>
					<a
						className="transition-colors hover:text-foreground"
						href="https://discord.gg/updatenight?ref=updatenight"
						rel="noopener noreferrer"
					>
						Discord
					</a>
					<a
						className="transition-colors hover:text-foreground"
						href="https://t.me/updatenight?ref=updatenight"
						rel="noopener noreferrer"
					>
						Telegram
					</a>
				</nav>
				<span className="text-[11px] text-muted-foreground/40 tabular-nums">
					&copy; {new Date().getFullYear()} Update Night
				</span>
			</div>
		</footer>
	);
}

function PageLayout() {
	useEffect(() => {
		const prevent = (e: DragEvent) => {
			if (e.target instanceof HTMLImageElement) {
				e.preventDefault();
				e.stopPropagation();
			}
		};
		document.addEventListener("dragstart", prevent, true);
		return () => document.removeEventListener("dragstart", prevent, true);
	}, []);

	return (
		<div className="flex h-svh flex-col">
			<Header />
			<div className="flex flex-1 flex-col overflow-hidden px-2">
				<div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-foreground/[0.06] bg-background dark:bg-foreground/[0.02]">
					<main className="flex-1 overflow-y-auto w-full">
						<Outlet />
					</main>
				</div>
				<div className="hidden sm:flex shrink-0 items-center py-3">
					<Footer />
				</div>
				<BottomNav />
			</div>
		</div>
	);
}

function RootDocument() {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
			</head>
			<body className="bg-muted text-foreground antialiased dark:bg-background">
				<NuqsAdapter>
					<QueryClientProvider client={queryClient}>
						<ThemeProvider
							attribute="class"
							defaultTheme="dark"
							disableTransitionOnChange
						>
							<TooltipProvider>
								<PageLayout />
								<Toaster />
								<SileoToaster position="top-center" theme="system" />
								<TanStackRouterDevtools position="bottom-left" />
							</TooltipProvider>
						</ThemeProvider>
					</QueryClientProvider>
				</NuqsAdapter>
				<Scripts />
			</body>
		</html>
	);
}
