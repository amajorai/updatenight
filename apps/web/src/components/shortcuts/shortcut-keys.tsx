"use client";

import { Kbd, KbdGroup } from "@updatenight/ui/components/kbd";
import { cn } from "@updatenight/ui/lib/utils";
import { Fragment } from "react";
import { keyCaps } from "@/src/lib/shortcuts/keys";
import { type ShortcutId, shortcutOf } from "@/src/lib/shortcuts/list";
import { useIsMac } from "@/src/lib/shortcuts/use-shortcuts";

/** More ways than this to press it are a row of keys: "0 to 9". */
const MOST_WAYS = 4;

function Word({ children }: { children: string }) {
	return (
		<span className="px-0.5 text-[12px] text-foreground/60">{children}</span>
	);
}

/** The caps of one way to press it: G then N, or Ctrl and K. */
function Caps({ keys, short }: { keys: string; short?: boolean }) {
	const mac = useIsMac();
	return keyCaps(keys, mac).map((caps, at) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the presses of a sequence never change their order
		<Fragment key={at}>
			{at > 0 && !short && <Word>then</Word>}
			{caps.map((cap) => (
				<Kbd key={cap}>{cap}</Kbd>
			))}
		</Fragment>
	));
}

/** Every way to press a shortcut, as the list behind "?" shows it. */
export function ShortcutKeys({
	className,
	id,
}: {
	className?: string;
	id: ShortcutId;
}) {
	const { keys } = shortcutOf(id);
	const range = keys.length > MOST_WAYS;
	const shown = range ? [keys[0] ?? "", keys.at(-1) ?? ""] : keys;
	return (
		<KbdGroup className={cn("shrink-0", className)}>
			{shown.map((one, at) => (
				<Fragment key={one}>
					{at > 0 && shown.length === 2 && <Word>{range ? "to" : "or"}</Word>}
					<Caps keys={one} />
				</Fragment>
			))}
		</KbdGroup>
	);
}

/**
 * The keys beside the words of a menu row or a link. Only the eye needs them
 * there, and only where there is a keyboard: not on a phone or a tablet.
 */
export function ShortcutHint({
	className,
	id,
}: {
	className?: string;
	id: ShortcutId;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"inline-flex shrink-0 items-center gap-1 max-sm:hidden pointer-coarse:hidden",
				className
			)}
			data-key-hint=""
		>
			<Caps keys={shortcutOf(id).keys[0] ?? ""} short />
		</span>
	);
}
