import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import {
	BADGE_TILE,
	BADGE_WORD,
	BADGE_WORD_PAGE,
	type BadgeState,
	type BadgeTone,
} from "@updatenight/ui/lib/badge-classes";
import { cn } from "@updatenight/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import {
	Check,
	Clock,
	Ellipsis,
	type LucideIcon,
	Minus,
	X,
} from "lucide-react";
import type { ReactNode } from "react";

/** The colours of a word badge. Most badges need only the plain one. */
const badgeVariants = cva(
	"w-fit justify-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&>svg]:pointer-events-none [&>svg]:size-3!",
	{
		variants: {
			variant: {
				default: "bg-foreground text-background [a]:hover:bg-foreground/85",
				secondary: "[a]:hover:bg-foreground/[0.11] [a]:hover:text-foreground",
				destructive:
					"bg-destructive/10 text-destructive dark:bg-destructive/20 [a]:hover:bg-destructive/20",
				outline: "[a]:hover:bg-foreground/[0.11] [a]:hover:text-foreground",
				ghost: "bg-transparent hover:bg-foreground/[0.06]",
				link: "bg-transparent text-primary underline-offset-4 hover:underline",
				brand: "bg-primary/10 text-primary",
			},
		},
		defaultVariants: {
			variant: "secondary",
		},
	}
);

/** Where a badge is: in a row or table, on a page, or on a picture. */
export type BadgeSize = "page" | "picture" | "row";

const TILE_BADGE: Record<BadgeSize, string> = {
	page: "inline-flex h-7 min-w-0 shrink-0 items-center gap-2 whitespace-nowrap font-medium text-[13px] text-foreground/75",
	picture:
		"inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] bg-background/95 pr-2 pl-1 font-medium text-[12px] text-foreground shadow-sm backdrop-blur",
	row: "inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap font-medium text-[12px] text-foreground/70",
};

const WORD_BADGE: Record<BadgeSize, string> = {
	page: BADGE_WORD_PAGE,
	picture: cn(TILE_BADGE.picture, "pl-2"),
	row: BADGE_WORD,
};

/** The coloured square with the white icon. Alone it is decoration. */
export function BadgeTile({
	className,
	icon: Icon,
	tone = "neutral",
}: {
	className?: string;
	icon: LucideIcon;
	tone?: BadgeTone;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex size-[18px] shrink-0 items-center justify-center rounded-[5.5px]",
				BADGE_TILE[tone],
				className
			)}
			data-slot="badge-tile"
		>
			<Icon className="size-[11.5px]" strokeWidth={2.4} />
		</span>
	);
}

export type BadgeProps = useRender.ComponentProps<"span"> &
	VariantProps<typeof badgeVariants> & {
		/** The white icon of the tile. Without it the badge is a word alone. */
		icon?: LucideIcon;
		/** Something else in the place of the tile, such as a face. */
		mark?: ReactNode;
		size?: BadgeSize;
		/** The colour of the tile. */
		tone?: BadgeTone;
	};

/**
 * The one badge of the site. Give it an `icon` and a `tone` for a type or a
 * status, and only a word for a tag or a fact. The types have their icons and
 * colours in `TypeBadge`, the states in `StatusBadge`.
 */
function Badge({
	children,
	className,
	icon,
	mark,
	render,
	size = "row",
	tone,
	variant = "secondary",
	...props
}: BadgeProps) {
	const tile = icon ? <BadgeTile icon={icon} tone={tone} /> : mark;
	return useRender({
		defaultTagName: "span",
		props: mergeProps<"span">(
			{
				children: tile ? (
					<>
						{tile}
						<span className="truncate">{children}</span>
					</>
				) : (
					children
				),
				className: cn(
					tile
						? TILE_BADGE[size]
						: [WORD_BADGE[size], badgeVariants({ variant })],
					className
				),
			},
			props
		),
		render,
		state: {
			slot: "badge",
			variant,
		},
	});
}

const STATES: Record<BadgeState, { icon: LucideIcon; tone: BadgeTone }> = {
	bad: { icon: X, tone: "red" },
	busy: { icon: Ellipsis, tone: "blue" },
	good: { icon: Check, tone: "green" },
	off: { icon: Minus, tone: "neutral" },
	waiting: { icon: Clock, tone: "amber" },
};

/** A status: a green check, an amber clock, a red cross, and the word. */
function StatusBadge({
	state,
	...props
}: Omit<BadgeProps, "icon" | "mark" | "tone" | "variant"> & {
	state: BadgeState;
}) {
	return <Badge {...STATES[state]} {...props} />;
}

export { Badge, badgeVariants, StatusBadge };
