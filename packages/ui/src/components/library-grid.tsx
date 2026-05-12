import type { ReactNode } from "react";

import { Grid } from "./grid";

interface LibraryGridProps {
	children: ReactNode;
	className?: string;
	empty?: ReactNode;
}

export function LibraryGrid({ children, empty, className }: LibraryGridProps) {
	const hasChildren = Array.isArray(children)
		? children.length > 0
		: Boolean(children);
	if (!hasChildren && empty) {
		return <>{empty}</>;
	}
	return (
		<Grid className={className} cols={3}>
			{children}
		</Grid>
	);
}
