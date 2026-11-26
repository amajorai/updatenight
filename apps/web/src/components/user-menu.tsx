"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import {
	BookMarked,
	BotMessageSquare,
	BriefcaseBusiness,
	Cable,
	LogOut,
	Megaphone,
	Monitor,
	Moon,
	Settings,
	Shield,
	Sparkles,
	Sun,
	TerminalSquare,
	User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { authClient } from "@/src/lib/auth-client";
import { getDiceBearUrl } from "@/src/lib/avatar";

function Avatar({
	name,
	image,
	className = "h-7 w-7",
}: {
	name?: string | null;
	image?: string | null;
	className?: string;
}) {
	const src = image ?? getDiceBearUrl(name ?? "user");
	return (
		// biome-ignore lint/performance/noImgElement: external/dynamic avatar URL
		// biome-ignore lint/correctness/useImageSize: size controlled via className prop
		<img
			alt={name ?? "User"}
			className={`${className} rounded-full object-cover`}
			src={src}
		/>
	);
}

const themeOptions = [
	{ value: "light", label: "Light", icon: Sun },
	{ value: "dark", label: "Dark", icon: Moon },
	{ value: "system", label: "System", icon: Monitor },
] as const;

function ThemeSection() {
	const { theme, setTheme } = useTheme();

	return (
		<div className="px-2 py-1.5">
			<p className="mb-2 text-muted-foreground text-xs">Theme</p>
			<div className="grid grid-cols-3 gap-1">
				{themeOptions.map(({ value, label, icon: Icon }) => (
					<Button
						className={`flex h-auto w-full flex-col items-center gap-1 rounded-lg py-1.5 text-xs ${
							theme === value
								? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
								: "text-muted-foreground hover:bg-foreground/5"
						}`}
						key={value}
						onClick={() => setTheme(value)}
						variant="ghost"
					>
						<Icon className="h-3.5 w-3.5" />
						{label}
					</Button>
				))}
			</div>
		</div>
	);
}

function DropdownContent({
	session,
	isAdmin,
	onSignOut,
}: {
	session: {
		user: {
			name?: string | null;
			email?: string | null;
			image?: string | null;
		};
	};
	isAdmin: boolean;
	onSignOut: () => void;
}) {
	const router = useRouter();
	const docsUrl = process.env.NEXT_PUBLIC_DOCS_URL;

	return (
		<DropdownMenuContent align="end" className="w-56 p-1.5">
			<DropdownMenuItem
				className="cursor-pointer gap-2.5 py-2"
				onClick={() => router.push("/profile")}
			>
				<Avatar
					className="h-7 w-7 shrink-0"
					image={session.user.image}
					name={session.user.name}
				/>
				<div className="min-w-0">
					<p className="truncate font-medium text-sm leading-none">
						{session.user.name}
					</p>
					<p className="mt-1 truncate text-muted-foreground text-xs leading-none">
						{session.user.email}
					</p>
				</div>
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() => router.push("/pricing")}
			>
				<Sparkles className="size-3.5" />
				Get Pro
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() => router.push("/library")}
			>
				<BookMarked className="size-3.5 text-muted-foreground" />
				Library
			</DropdownMenuItem>
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() => router.push("/portfolio")}
			>
				<BriefcaseBusiness className="size-3.5 text-muted-foreground" />
				Builder portfolio
			</DropdownMenuItem>
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() => router.push("/advertise")}
			>
				<Megaphone className="size-3.5 text-muted-foreground" />
				Advertise
			</DropdownMenuItem>
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() => router.push("/account")}
			>
				<Settings className="size-3.5 text-muted-foreground" />
				Account Settings
			</DropdownMenuItem>
			{isAdmin && (
				<DropdownMenuItem
					className="cursor-pointer gap-2"
					onClick={() => router.push("/admin")}
				>
					<Shield className="size-3.5 text-muted-foreground" />
					Admin Panel
				</DropdownMenuItem>
			)}
			<DropdownMenuSeparator />
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() =>
					window.open(
						"https://github.com/amajorai/updatenight-cli",
						"_blank",
						"noopener,noreferrer"
					)
				}
			>
				<TerminalSquare className="size-3.5 text-muted-foreground" />
				CLI
			</DropdownMenuItem>
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() =>
					window.open(
						"https://github.com/amajorai/updatenight-mcp",
						"_blank",
						"noopener,noreferrer"
					)
				}
			>
				<Cable className="size-3.5 text-muted-foreground" />
				MCP Server
			</DropdownMenuItem>
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={() =>
					window.open(
						"https://github.com/amajorai/updatenight-skill",
						"_blank",
						"noopener,noreferrer"
					)
				}
			>
				<BotMessageSquare className="size-3.5 text-muted-foreground" />
				Skill
			</DropdownMenuItem>
			{docsUrl && (
				<DropdownMenuItem
					className="cursor-pointer gap-2"
					onClick={() => window.open(docsUrl, "_blank", "noopener,noreferrer")}
				>
					<BookMarked className="size-3.5 text-muted-foreground" />
					Docs
				</DropdownMenuItem>
			)}
			<DropdownMenuSeparator />
			<ThemeSection />
			<DropdownMenuSeparator />
			<DropdownMenuItem
				className="cursor-pointer gap-2"
				onClick={onSignOut}
				variant="destructive"
			>
				<LogOut className="size-3.5" />
				Sign Out
			</DropdownMenuItem>
		</DropdownMenuContent>
	);
}

export default function UserMenu({
	variant = "default",
}: {
	variant?: "default" | "nav";
}) {
	const router = useRouter();
	const { data: session, isPending } = authClient.useSession();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	const handleSignOut = () => {
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => router.push("/"),
			},
		});
	};

	if (!mounted || isPending) {
		return variant === "nav" ? (
			<div className="flex flex-1 items-center justify-center py-4">
				<Skeleton className="h-5 w-5 rounded-full" />
			</div>
		) : (
			<Skeleton className="h-7 w-7 rounded-full" />
		);
	}

	if (!session) {
		if (variant === "nav") {
			return (
				<Link
					className="flex flex-1 items-center justify-center py-4 text-foreground/40 transition-colors hover:text-foreground"
					href="/login"
				>
					<User className="h-5 w-5" />
				</Link>
			);
		}
		return (
			<Link href="/login">
				<Button size="sm">Sign In</Button>
			</Link>
		);
	}

	const role = (session.user as { role?: string }).role ?? "user";
	const isAdmin = role === "admin" || role === "editor";

	if (variant === "nav") {
		return (
			<DropdownMenu>
				<DropdownMenuTrigger className="flex flex-1 items-center justify-center py-4 text-foreground/40 outline-none transition-colors hover:text-foreground">
					<Avatar
						className="h-5 w-5"
						image={session.user.image}
						name={session.user.name}
					/>
				</DropdownMenuTrigger>
				<DropdownContent
					isAdmin={isAdmin}
					onSignOut={handleSignOut}
					session={session}
				/>
			</DropdownMenu>
		);
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger className="cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring">
				<Avatar image={session.user.image} name={session.user.name} />
			</DropdownMenuTrigger>
			<DropdownContent
				isAdmin={isAdmin}
				onSignOut={handleSignOut}
				session={session}
			/>
		</DropdownMenu>
	);
}
