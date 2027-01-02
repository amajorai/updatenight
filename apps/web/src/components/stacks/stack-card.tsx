import {
	type StackCard as StackCardData,
	type StackCardLogo,
	sharedStackPath,
} from "@updatenight/types/stack";
import { EntryLogoImage } from "@updatenight/ui/components/entry-logo-image";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import Link from "next/link";
import { stackItemCount } from "@/src/lib/shared-stacks";

export const LOGO_TILE =
	"grid size-9 shrink-0 place-items-center overflow-hidden rounded-[22%] bg-background ring-1 ring-black/5 dark:ring-white/10";

/** A tool's tile: its logo, or the first letter of its name. */
export function LogoTile({ logo }: { logo: StackCardLogo }) {
	const letter = (
		<span className="font-medium text-[14px] text-foreground/60">
			{logo.name.trim().slice(0, 1).toUpperCase() || "?"}
		</span>
	);
	return (
		<span className={LOGO_TILE} title={logo.name}>
			{logo.logo ? (
				<EntryLogoImage
					className="size-full object-cover"
					fallback={letter}
					src={logo.logo}
				/>
			) : (
				letter
			)}
		</span>
	);
}

/**
 * A stack in the Stacks directory: the logos of its first tools, its title,
 * whose it is and how much is in it. The whole card opens the stack.
 */
export function StackCard({ stack }: { stack: StackCardData }) {
	const path = sharedStackPath(stack.id);
	const names = stack.logos.map((logo) => logo.name).join(", ");
	return (
		<article
			className="group/card relative flex min-w-0 flex-col rounded-2xl bg-frame p-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-frame-hover sm:p-5"
			data-key-row=""
		>
			<div aria-hidden="true" className="flex flex-wrap gap-1.5">
				{stack.logos.map((logo) => (
					<LogoTile key={logo.name} logo={logo} />
				))}
			</div>
			<span className="sr-only">With {names}.</span>
			<h3 className="mt-4 break-words font-medium text-[15.5px] text-foreground leading-snug tracking-[-0.01em]">
				<Link
					className="outline-none after:absolute after:inset-0 after:rounded-2xl"
					href={path}
				>
					{stack.title}
				</Link>
			</h3>
			<p className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-foreground/60">
				<span aria-hidden="true" className="contents">
					<UserAvatar className="size-4" name={stack.owner.name} />
				</span>
				<span className="truncate">
					{stack.owner.name}
					{stack.known?.role && (
						<span className="text-foreground/60">, {stack.known.role}</span>
					)}
				</span>
			</p>
			{stack.description && (
				<p className="mt-2 line-clamp-2 break-words text-[13.5px] text-foreground/60 leading-relaxed">
					{stack.description}
				</p>
			)}
			<p className="mt-auto pt-3 text-[12.5px] text-foreground/60 tabular-nums">
				{stackItemCount(stack.itemCount)}
				<span aria-hidden="true" className="px-1.5 text-foreground/30">
					/
				</span>
				{stack.known ? "Checked" : "Updated"}{" "}
				<LocalTime
					format="date"
					plainDays={Boolean(stack.known)}
					value={stack.updatedAt}
				/>
			</p>
		</article>
	);
}
