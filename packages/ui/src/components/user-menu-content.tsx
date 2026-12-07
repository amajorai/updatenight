"use client";

import {
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { ThemePicker } from "@updatenight/ui/components/theme-picker";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import {
	BookMarked,
	BotMessageSquare,
	Cable,
	LogOut,
	type LucideIcon,
	TerminalSquare,
} from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

/** One menu row. Internal rows use the app's router; external rows open a new tab. */
export type UserMenuItem<THref extends string> = {
	icon: LucideIcon;
	label: string;
	/** Draws the icon in the text colour instead of muted (Get Pro). */
	strong?: boolean;
} & ({ external?: false; href: THref } | { external: true; href: string });

/** How a menu row navigates: a router link to render as, or a click handler. */
export interface UserMenuLinkProps {
	onClick?: () => void;
	render?: ReactElement;
}

const itemClass = "cursor-pointer gap-2";

/** The CLI, MCP server and agent skill repositories, plus the docs when the app has a docs URL. */
export function updateNightToolLinks(docsUrl?: string): UserMenuItem<never>[] {
	const links: UserMenuItem<never>[] = [
		{
			external: true,
			href: "https://github.com/amajorai/updatenight-cli",
			icon: TerminalSquare,
			label: "CLI",
		},
		{
			external: true,
			href: "https://github.com/amajorai/updatenight-mcp",
			icon: Cable,
			label: "MCP server",
		},
		{
			external: true,
			href: "https://github.com/amajorai/updatenight-skill",
			icon: BotMessageSquare,
			label: "Agent skill",
		},
	];
	if (docsUrl) {
		links.push({
			external: true,
			href: docsUrl,
			icon: BookMarked,
			label: "Docs",
		});
	}
	return links;
}

/**
 * The signed in user's dropdown: profile row, the app's sections of links,
 * theme picker and sign out. Each app passes its own rows and router.
 */
export function UserMenuContent<THref extends string>({
	afterProfile,
	align = "end",
	className = "w-60 p-1.5",
	linkProps,
	onSignOut,
	profileHref,
	sections,
	side,
	signOutLabel = "Sign out",
	user,
}: {
	/** Shown right under the profile row (for example the organization submenu). */
	afterProfile?: ReactNode;
	/** Which edge of the trigger the menu lines up with. */
	align?: "center" | "end" | "start";
	className?: string;
	linkProps: (href: THref) => UserMenuLinkProps;
	onSignOut: () => void;
	profileHref: THref;
	/** Groups of rows, drawn with a separator before each group. */
	sections: UserMenuItem<THref>[][];
	/** Where the menu opens: over a trigger that sits at the foot of the page. */
	side?: "bottom" | "top";
	signOutLabel?: string;
	user: { email?: string | null; image?: string | null; name?: string | null };
}) {
	return (
		<DropdownMenuContent align={align} className={className} side={side}>
			<DropdownMenuItem
				className="cursor-pointer gap-2.5 py-2"
				{...linkProps(profileHref)}
			>
				<UserAvatar
					className="h-7 w-7 shrink-0"
					image={user.image}
					name={user.name}
				/>
				<div className="min-w-0">
					<p className="truncate font-medium text-sm leading-none">
						{user.name}
					</p>
					<p className="mt-1 truncate text-muted-foreground text-xs leading-none">
						{user.email}
					</p>
				</div>
			</DropdownMenuItem>
			{afterProfile}
			{sections.map((section) => (
				<Fragment key={section.map((item) => item.href).join(" ")}>
					<DropdownMenuSeparator />
					{section.map((item) => (
						<DropdownMenuItem
							className={itemClass}
							key={item.href}
							{...(item.external
								? {
										render: (
											// biome-ignore lint/a11y/useAnchorContent: content is passed as menu item children
											<a
												href={item.href}
												rel="noopener noreferrer"
												target="_blank"
											/>
										),
									}
								: linkProps(item.href))}
						>
							<item.icon
								className={
									item.strong ? "size-3.5" : "size-3.5 text-muted-foreground"
								}
							/>
							{item.label}
						</DropdownMenuItem>
					))}
				</Fragment>
			))}
			<DropdownMenuSeparator />
			<ThemePicker />
			<DropdownMenuSeparator />
			<DropdownMenuItem
				className={itemClass}
				onClick={onSignOut}
				variant="destructive"
			>
				<LogOut className="size-3.5" />
				{signOutLabel}
			</DropdownMenuItem>
		</DropdownMenuContent>
	);
}
