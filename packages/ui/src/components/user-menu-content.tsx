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
import { Fragment, type ReactElement, type ReactNode } from "react";

/**
 * One menu row. Internal rows use the app's router, `ownSite` rows are pages
 * of our own sites (the docs) and open in the same tab, external rows are
 * other sites and open a new tab, and a row with `onSelect` runs it (it
 * opens a dialog, for example).
 */
export type UserMenuItem<THref extends string> = {
	/** How much is new behind the row, shown at its end (unread messages). */
	badge?: number;
	/** What the number counts, for screen readers. */
	badgeWord?: string;
	icon: LucideIcon;
	label: string;
	/** Draws the icon in the text colour instead of muted (Get Pro). */
	strong?: boolean;
} & (
	| { external?: false; href: THref; onSelect?: undefined; ownSite?: false }
	| { external: true; href: string; onSelect?: undefined; ownSite?: false }
	| { external?: false; href: string; onSelect?: undefined; ownSite: true }
	| {
			external?: undefined;
			href?: undefined;
			onSelect: () => void;
			ownSite?: undefined;
	  }
);

/** How a menu row navigates: a router link to render as, or a click handler. */
export interface UserMenuLinkProps {
	/** Runs once the menu has closed: for a row that opens a dialog. */
	afterClose?: () => void;
	onClick?: () => void;
	render?: ReactElement;
}

const itemClass = "cursor-pointer gap-2";

/** The highest count a row spells out; above it there is a plus. */
const BADGE_MAX = 99;

const PATH_RE = /^\/(?!\/)/;

/**
 * How one row acts: its action, the app's router, the same tab (another of
 * our own sites) or a new tab (another site).
 */
function rowProps<THref extends string>(
	item: UserMenuItem<THref>,
	linkProps: (href: THref) => UserMenuLinkProps
): UserMenuLinkProps {
	if (item.onSelect) {
		return { afterClose: item.onSelect };
	}
	if (item.ownSite) {
		// A path is a page of this app: its router opens it in place. A full
		// address is another of our hosts: it loads in the same tab, so Back
		// returns here.
		return PATH_RE.test(item.href)
			? linkProps(item.href as THref)
			: {
					render: (
						// biome-ignore lint/a11y/useAnchorContent: content is passed as menu item children
						<a href={item.href} />
					),
				};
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

const TRAILING_SLASHES = /\/+$/;

/**
 * The CLI, MCP server and agent skill pages of the docs, plus the docs home
 * when `withDocs` is set. The docs are our own pages, so these rows open in
 * the same tab: `docsUrl` is a path on the app ("/docs") or the docs' full
 * address when an app runs on another host.
 */
export function updateNightToolLinks(
	docsUrl: string,
	{ withDocs = false }: { withDocs?: boolean } = {}
): UserMenuItem<never>[] {
	const docs = docsUrl.replace(TRAILING_SLASHES, "");
	const row = (
		page: string,
		icon: LucideIcon,
		label: string
	): UserMenuItem<never> => ({
		href: page ? `${docs}/${page}` : docs,
		icon,
		label,
		ownSite: true,
	});
	return [
		row("cli", TerminalSquare, "CLI"),
		row("mcp", Cable, "MCP server"),
		row("skill", BotMessageSquare, "Agent skill"),
		...(withDocs ? [row("", BookMarked, "Docs")] : []),
	];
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
	rowHint,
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
	/** What stands at the end of a row, such as its keyboard shortcut. */
	rowHint?: (item: UserMenuItem<THref>) => ReactNode;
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
							{item.badge ? (
								<span className="ml-auto rounded-full bg-foreground px-1.5 py-0.5 font-medium text-[11px] text-background tabular-nums leading-none">
									{item.badge > BADGE_MAX ? `${BADGE_MAX}+` : item.badge}
									<span className="sr-only"> {item.badgeWord ?? "unread"}</span>
								</span>
							) : null}
							{rowHint?.(item)}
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
