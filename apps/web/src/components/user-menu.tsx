import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { BookMarked, LogOut, Settings, Shield, User } from "lucide-react";

import { authClient } from "@/lib/auth-client";

function Avatar({ name, image }: { name?: string | null; image?: string | null }) {
	const initial = name?.[0]?.toUpperCase() ?? "?";
	if (image) {
		return (
			<img
				alt={name ?? "User"}
				className="h-7 w-7 rounded-full object-cover ring-2 ring-border"
				src={image}
			/>
		);
	}
	return (
		<div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-xs font-semibold ring-2 ring-border">
			{initial}
		</div>
	);
}

export default function UserMenu() {
	const navigate = useNavigate();
	const { data: session, isPending } = authClient.useSession();

	if (isPending) {
		return <Skeleton className="h-7 w-7 rounded-full" />;
	}

	if (!session) {
		return (
			<Link to="/login">
				<Button size="sm" variant="outline">Sign In</Button>
			</Link>
		);
	}

	const role = (session.user as { role?: string }).role ?? "user";
	const isAdmin = role === "admin" || role === "editor";

	const handleSignOut = () => {
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => navigate({ to: "/" }),
			},
		});
	};

	return (
		<DropdownMenu>
			<DropdownMenuTrigger className="cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring">
				<Avatar image={session.user.image} name={session.user.name} />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-56 p-1.5">
				<div className="px-2 py-2">
					<p className="truncate font-medium text-sm leading-none">
						{session.user.name}
					</p>
					<p className="mt-1 truncate text-muted-foreground text-xs leading-none">
						{session.user.email}
					</p>
				</div>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					className="cursor-pointer gap-2 rounded-md"
					onClick={() => navigate({ to: "/profile" })}
				>
					<User className="size-3.5 text-muted-foreground" />
					Profile
				</DropdownMenuItem>
				<DropdownMenuItem
					className="cursor-pointer gap-2 rounded-md"
					onClick={() => navigate({ to: "/library" })}
				>
					<BookMarked className="size-3.5 text-muted-foreground" />
					Library
				</DropdownMenuItem>
				<DropdownMenuItem
					className="cursor-pointer gap-2 rounded-md"
					onClick={() => navigate({ to: "/account" })}
				>
					<Settings className="size-3.5 text-muted-foreground" />
					Account Settings
				</DropdownMenuItem>
				{isAdmin && (
					<DropdownMenuItem
						className="cursor-pointer gap-2 rounded-md"
						onClick={() => navigate({ to: "/admin" })}
					>
						<Shield className="size-3.5 text-muted-foreground" />
						Admin Panel
					</DropdownMenuItem>
				)}
				<DropdownMenuSeparator />
				<DropdownMenuItem
					className="cursor-pointer gap-2 rounded-md"
					variant="destructive"
					onClick={handleSignOut}
				>
					<LogOut className="size-3.5" />
					Sign Out
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
