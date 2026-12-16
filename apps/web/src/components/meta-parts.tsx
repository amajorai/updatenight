import { Children, Fragment, type ReactNode } from "react";

/**
 * The parts of a meta line that show. `false`, `true`, `null`, `undefined`
 * and empty strings are dropped, so `{cond && <Part />}` leaves no gap.
 */
export function shownParts(parts: ReactNode): ReactNode[] {
	return Children.toArray(parts).filter((part) => part !== "");
}

/**
 * A line of facts such as "Outlet · 1h ago · 3 views", without its wrapper:
 * each child is one part. A dot sits only between two parts that show,
 * never at an end or twice in a row. A part that can render nothing (such
 * as `OriginMark` for a story found automatically) must be left out with a
 * condition, since what a component renders is not known here.
 */
export function MetaParts({
	children,
	separatorClassName,
}: {
	children: ReactNode;
	separatorClassName?: string;
}) {
	return shownParts(children).map((part, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the parts are a fixed list, in order
		<Fragment key={index}>
			{index > 0 && (
				<span aria-hidden="true" className={separatorClassName}>
					·
				</span>
			)}
			{part}
		</Fragment>
	));
}
