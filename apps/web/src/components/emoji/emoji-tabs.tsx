import { cn } from "@updatenight/ui/lib/utils";
import {
	Apple,
	Clock,
	Flag,
	Hash,
	Leaf,
	Lightbulb,
	type LucideIcon,
	PersonStanding,
	Plane,
	Smile,
	Trophy,
} from "lucide-react";
import type { GridGroup } from "./emoji-grid";

/** One icon for each group of the list, by the group's id. */
const ICONS: Record<string, LucideIcon> = {
	activities: Trophy,
	flags: Flag,
	food: Apple,
	nature: Leaf,
	objects: Lightbulb,
	people: PersonStanding,
	recent: Clock,
	smileys: Smile,
	symbols: Hash,
	travel: Plane,
};

/** The groups under the emoji: a press goes to the group. */
export function EmojiTabs({
	groups,
	onGo,
	place,
}: {
	groups: readonly GridGroup[];
	onGo: (id: string) => void;
	/** The group on the screen now. */
	place: string;
}) {
	return (
		<nav
			aria-label="Emoji groups"
			className="flex shrink-0 border-foreground/8 border-t px-1.5"
		>
			{groups.map(({ id, label }) => {
				const Icon = ICONS[id] ?? Smile;
				return (
					<button
						aria-current={id === place ? "true" : undefined}
						aria-label={label}
						className={cn(
							"flex h-10 pointer-coarse:h-11 min-w-0 flex-1 items-center justify-center rounded-lg outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
							id === place ? "text-foreground" : "text-foreground/45"
						)}
						key={id}
						onClick={() => onGo(id)}
						title={label}
						type="button"
					>
						<Icon aria-hidden="true" className="size-[18px]" />
					</button>
				);
			})}
		</nav>
	);
}
