import { cn } from "@updatenight/ui/lib/utils";
import { PageShare } from "./page-share";

/**
 * "Share this list" under a list page (tools, skills, MCP servers, libraries,
 * publishers, news). It sits after the list instead of in its header, so the
 * list components stay as they are and the redesigned directory can take it
 * with one element.
 */
export function ListShare({
	className,
	path,
	title,
}: {
	className?: string;
	/** The list's path, such as `/tools`. Filters are left out on purpose. */
	path: string;
	/** The list's title, such as "MCP servers". */
	title: string;
}) {
	return (
		<div
			className={cn(
				"mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 pt-6 pb-10 text-foreground/55 text-sm",
				className
			)}
		>
			<span>Know someone who would like this list?</span>
			<PageShare
				align="start"
				kind="list"
				path={path}
				title={title}
				variant="bar"
			/>
		</div>
	);
}
