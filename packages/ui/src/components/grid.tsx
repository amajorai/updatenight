import type { ReactNode } from "react";
import { cn } from "../lib/utils";

interface GridProps {
	children: ReactNode;
	className?: string;
	cols?: 2 | 3 | 4 | 6;
}

export function Grid({ children, className, cols = 3 }: GridProps) {
	const colMap = {
		2: "grid-cols-1 sm:grid-cols-2",
		3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
		4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
		6: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6",
	};
	return (
		<div className={cn("grid gap-4", colMap[cols], className)}>{children}</div>
	);
}
