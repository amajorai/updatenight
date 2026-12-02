import { cn } from "@updatenight/ui/lib/utils";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { ChipRow } from "@/src/components/directory/chip-row";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import {
	DIRECTORY_PATH,
	DIRECTORY_TYPES,
	type DirectoryType,
	type DirectoryTypeId,
	directoryHref,
} from "@/src/lib/directory";

export interface DirectoryFilterState {
	categories: string[];
	category?: string;
	counts: Partial<Record<DirectoryTypeId, number>>;
	q?: string;
	type: DirectoryType;
}

/**
 * The directory's filters: a search field, one pill per type with its count,
 * and the categories of the chosen type. Every filter is a plain link or a GET
 * form, so each view has its own shareable URL and works without JavaScript.
 */
export function DirectoryFilters({
	categories,
	category,
	counts,
	q,
	type,
}: DirectoryFilterState) {
	return (
		<div className="mb-8 space-y-4">
			<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
				<ChipRow
					active={type.id}
					className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
					label="Filter by type"
				>
					{DIRECTORY_TYPES.map((option) => {
						const on = option.id === type.id;
						const count = counts[option.id];
						return (
							<Link
								aria-current={on ? "page" : undefined}
								className={pillClass(on)}
								href={directoryHref({ type: option.id, category, q })}
								key={option.id}
								scroll={false}
							>
								{option.label}
								{count !== undefined && (
									<span
										className={cn(
											"tabular-nums",
											on ? "text-background/55" : "text-foreground/35"
										)}
									>
										{count.toLocaleString("en-US")}
									</span>
								)}
							</Link>
						);
					})}
				</ChipRow>
				<form
					action={DIRECTORY_PATH}
					className="flex h-10 w-full items-center gap-2 rounded-full bg-frame pr-1.5 pl-4 ring-1 ring-transparent transition focus-within:bg-background focus-within:ring-foreground/15 lg:max-w-sm"
					method="get"
				>
					{type.id !== "all" && (
						<input name="type" type="hidden" value={type.id} />
					)}
					{category && <input name="category" type="hidden" value={category} />}
					<Search
						aria-hidden="true"
						className="size-4 shrink-0 text-foreground/40"
					/>
					<label className="sr-only" htmlFor="directory-q">
						Search the directory
					</label>
					<input
						className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-foreground/40"
						defaultValue={q}
						id="directory-q"
						name="q"
						placeholder={
							type.id === "all"
								? "Search tools, skills, MCP servers..."
								: `Search ${type.label.toLowerCase()}...`
						}
						type="search"
					/>
					{q && (
						<Link
							aria-label="Clear search"
							className="flex size-7 shrink-0 items-center justify-center rounded-full text-foreground/50 transition-colors hover:bg-frame-hover hover:text-foreground"
							href={directoryHref({ type: type.id, category })}
						>
							<X className="size-3.5" />
						</Link>
					)}
				</form>
			</div>
			{(categories.length > 0 || category) && (
				<ChipRow
					active={category}
					className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
					label="Filter by category"
				>
					<Link
						aria-current={category ? undefined : "page"}
						className={pillClass(!category, "h-8 px-3.5 text-[13px]")}
						href={directoryHref({ type: type.id, q })}
						scroll={false}
					>
						Every category
					</Link>
					{categories.map((name) => {
						const on = name === category;
						return (
							<Link
								aria-current={on ? "page" : undefined}
								className={pillClass(on, "h-8 px-3.5 text-[13px]")}
								href={directoryHref({
									type: type.id,
									category: on ? undefined : name,
									q,
								})}
								key={name}
								scroll={false}
							>
								{name}
								{on && <X aria-hidden="true" className="size-3" />}
							</Link>
						);
					})}
				</ChipRow>
			)}
		</div>
	);
}

/** Previous and next pages of the current view. */
export function DirectoryPager({
	category,
	page,
	pages,
	q,
	type,
}: {
	category?: string;
	page: number;
	pages: number;
	q?: string;
	type: DirectoryTypeId;
}) {
	if (pages <= 1) {
		return null;
	}
	const link = (to: number) => directoryHref({ type, category, q, page: to });
	return (
		<nav
			aria-label="Pages"
			className="mt-14 flex items-center justify-center gap-2"
		>
			{page > 1 ? (
				<Link className={pillClass(false)} href={link(page - 1)} rel="prev">
					Previous
				</Link>
			) : null}
			<span className="px-3 text-[13.5px] text-foreground/50 tabular-nums">
				Page {page} of {pages.toLocaleString("en-US")}
			</span>
			{page < pages ? (
				<Link className={pillClass(false)} href={link(page + 1)} rel="next">
					Next
				</Link>
			) : null}
		</nav>
	);
}
