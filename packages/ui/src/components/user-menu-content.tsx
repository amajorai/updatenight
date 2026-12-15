"use client";

import {
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerSeparator,
} from "@updatenight/ui/components/drop-drawer";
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
import { Fragment, type ReactElement } from "react";

/**
 * One menu row. Internal rows use the app's router, external rows open a new
 * tab, and a row with `onSelect` runs it (it opens a dialog, for example).
 */
export type UserMenuItem<THref extends string> = {
	icon: LucideIcon;
	label: string;
	/** Draws the icon in the text colour instead of muted (Get Pro). */
	strong?: boolean;
} & (
	| { external?: false; href: THref; onSelect?: undefined }
	| { external: true; href: string; onSelect?: undefined }
	| { external?: undefined; href?: undefined; onSelect: () => void }
);

/** How a menu row navigates: a router link to render as, or a click handler. */
export interface UserMenuLinkProps {
	/** Runs once the menu has closed: for a row that opens a dialog. */
	afterClose?: () => void;
	onClick?: () => void;
	render?: ReactElement;
}

const itemClass = "cursor-pointer gap-2";

/** How one row acts: its action, a new tab, or the app's router. */
function rowProps<THref extends string>(
	item: UserMenuItem<THref>,
	linkProps: (href: THref) => UserMenuLinkProps
): UserMenuLinkProps {
	if (item.onSelect) {
		return { afterClose: item.onSelect };
	}
	if (item.external) {
		return {
			render: (
				// biome-ignore lint/a11y/useAnchorContent: content is passed as menu item children
				<a href={item.href} rel="noopener noreferrer" target="_blank" />
			),
		};
	}
	return linkProps(item.href);
}

/** The CLI, MCP server and agent skill repositories, plus the docs site when an app passes its address (it opens in a new tab). */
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
 * The signed in user's dropdown: the app's sections of links, theme picker
 * and sign out, under a profile row when the trigger itself does not already
 * show who is signed in. Each app passes its own rows and router.
 */
export function UserMenuContent<THref extends string>({
	align = "end",
	className = "w-60 p-1.5",
	linkProps,
	onSignOut,
	profileHref,
	sections,
	side,
	sideOffset,
	signOutLabel = "Sign out",
	user,
}: {
	/** Which edge of the trigger the menu lines up with. */
	align?: "center" | "end" | "start";
	className?: string;
	linkProps: (href: THref) => UserMenuLinkProps;
	onSignOut: () => void;
	/**
	 * Where the profile row at the top leads. Leave it out where the trigger
	 * already shows the name and the navigation has the profile link.
	 */
	profileHref?: THref;
	/** Groups of rows, drawn with a separator between groups. */
	sections: UserMenuItem<THref>[][];
	/** Where the menu opens: over a trigger that sits at the foot of the page. */
	side?: "bottom" | "top";
	/** The gap between the trigger and the menu, in pixels. */
	sideOffset?: number;
	signOutLabel?: string;
	user: {
		email?: string | null;
		/** The @username, shown under the name in place of the email. */
		handle?: string | null;
		image?: string | null;
		name?: string | null;
	};
}) {
	return (
		<DropDrawerContent
			align={align}
			className={className}
			side={side}
			sideOffset={sideOffset}
		>
			{profileHref !== undefined && (
				<DropDrawerItem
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
							{user.handle ? `@${user.handle}` : user.email}
						</p>
					</div>
				</DropDrawerItem>
			)}
			{sections.map((section, index) => (
				<Fragment key={section.map((item) => item.label).join(" ")}>
					{(index > 0 || profileHref !== undefined) && <DropDrawerSeparator />}
					{section.map((item) => (
						<DropDrawerItem
							className={itemClass}
							key={item.label}
							{...rowProps(item, linkProps)}
						>
							<item.icon
								className={
									item.strong ? "size-3.5" : "size-3.5 text-muted-foreground"
								}
							/>
							{item.label}
						</DropDrawerItem>
					))}
				</Fragment>
			))}
			<DropDrawerSeparator />
			<ThemePicker />
			<DropDrawerSeparator />
			<DropDrawerItem
				className={itemClass}
				onClick={onSignOut}
				variant="destructive"
			>
				<LogOut className="size-3.5" />
				{signOutLabel}
			</DropDrawerItem>
		</DropDrawerContent>
	);
}
