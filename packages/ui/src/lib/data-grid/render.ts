import type * as React from "react";

export function flexRender<TProps extends object>(
	Comp: ((props: TProps) => React.ReactNode) | string | undefined,
	props: TProps
): React.ReactNode {
	if (typeof Comp === "string") {
		return Comp;
	}
	return Comp?.(props);
}
