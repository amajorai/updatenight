import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { createMiddleware } from "@tanstack/react-start";
import { Toaster } from "@updatenight/ui/components/sonner";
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
		links: [{ rel: "stylesheet", href: appCss }],
	}),

	component: RootDocument,
});

function Footer() {
	return (
		<footer className="mt-16 border-t py-8">
			<div className="container mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-muted-foreground text-xs sm:flex-row sm:items-center">
				<span className="font-medium text-[#F5C518]">Update Night</span>
				<nav className="flex flex-wrap gap-4">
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
				<span className="tabular-nums">
					&copy; {new Date().getFullYear()} Update Night
				</span>
			</div>
		</footer>
	);
}

function RootDocument() {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
			</head>
			<body className="bg-background text-foreground antialiased">
				<ThemeProvider
					attribute="class"
					defaultTheme="dark"
					disableTransitionOnChange
				>
					<div className="flex min-h-svh flex-col">
						<Header />
						<main className="flex-1">
							<Outlet />
						</main>
						<Footer />
					</div>
					<Toaster richColors />
					<TanStackRouterDevtools position="bottom-left" />
				</ThemeProvider>
				<Scripts />
			</body>
		</html>
	);
}
