import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { createMiddleware } from "@tanstack/react-start";
import { Toaster } from "@updatenight/ui/components/sonner";
import { Toaster as SileoToaster } from "sileo";
import { evlogErrorHandler } from "evlog/nitro/v3";
import { ThemeProvider } from "next-themes";

import Header from "../components/header";

import appCss from "../index.css?url";

export type RouterAppContext = Record<never, never>;

export const Route = createRootRouteWithContext<RouterAppContext>()({
	server: {
		middleware: [createMiddleware().server(evlogErrorHandler)],
	},

	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "Update Night — AI dev tool catalog" },
			{
				name: "description",
				content:
					"Find, remember, and rediscover AI dev tools. A searchable catalog of tools, agent frameworks, libraries, SDKs, skills, and MCP servers.",
			},
		],
		links: [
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
					<a
						className="transition-colors hover:text-foreground"
						href="/pricing"
					>
						Pricing
					</a>
					<a className="transition-colors hover:text-foreground" href="/news">
						News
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
	const { location } = useRouterState();
	const isAdmin = location.pathname.startsWith("/admin");

	if (isAdmin) {
		return (
			<div className="flex min-h-svh flex-col">
				<Header />
				<div className="flex flex-1 px-2 pb-2">
					<Outlet />
				</div>
			</div>
		);
	}

	return (
		<div className="flex h-svh flex-col">
			<Header />
			<div className="flex flex-1 flex-col overflow-hidden px-2">
				<div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-foreground/[0.06] bg-background dark:bg-foreground/[0.02]">
					<main className="flex-1 overflow-y-auto">
						<Outlet />
					</main>
				</div>
				<div className="flex shrink-0 items-center py-5">
					<Footer />
				</div>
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
				<ThemeProvider
					attribute="class"
					defaultTheme="dark"
					disableTransitionOnChange
				>
					<PageLayout />
					<Toaster />
					<SileoToaster position="top-center" />
					<TanStackRouterDevtools position="bottom-left" />
				</ThemeProvider>
				<Scripts />
			</body>
		</html>
	);
}
