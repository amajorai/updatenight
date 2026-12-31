import { cn } from "@updatenight/ui/lib/utils";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { ChipRow } from "@/src/components/directory/chip-row";
import { DirectoryCategoryDrawer } from "@/src/components/directory/directory-category-drawer";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import {
	type ComponentsView,
	DIRECTORY_PATH,
	DIRECTORY_TYPES,
	type DirectorySort,
	type DirectoryType,
	type DirectoryTypeId,
	directoryHref,
	directorySorts,
} from "@/src/lib/directory";

export interface DirectoryFilterState {
	categories: string[];
	category?: string;
	counts: Partial<Record<DirectoryTypeId, number>>;
	q?: string;
	/** The order of the list; every filter keeps it where it still applies. */
	sort?: DirectorySort;
	type: DirectoryType;
	/** Components only: its libraries, or every component in one list. */
	view?: ComponentsView;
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
	sort,
	type,
	view,
}: DirectoryFilterState) {
	const everyComponent = type.id === "components" && view === "all";
	// The order the view opens in needs no field in the search form.
	const chosenSort =
		sort && sort !== directorySorts(type.id, view, q)[0] ? sort : undefined;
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
								href={directoryHref({ type: option.id, category, q, sort })}
								key={option.id}
								scroll={false}
							>
								{option.label}
								{count !== undefined && (
									<span
										className={cn(
											"tabular-nums",
											on ? "text-background/70" : "text-foreground/60"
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
					className="flex h-10 w-full items-center gap-2 rounded-full bg-frame pr-1.5 pl-4 lg:max-w-sm"
					method="get"
				>
					{type.id !== "all" && (
						<input name="type" type="hidden" value={type.id} />
					)}
					{everyComponent && <input name="view" type="hidden" value="all" />}
					{category && <input name="category" type="hidden" value={category} />}
					{chosenSort && <input name="sort" type="hidden" value={chosenSort} />}
					<Search
						aria-hidden="true"
						className="size-4 shrink-0 text-foreground/40"
					/>
					<label className="sr-only" htmlFor="directory-q">
						Search the directory
					</label>
					<input
						className={cn(
							"h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-foreground/60",
							// The cross of the browser would stand next to ours.
							q && "[&::-webkit-search-cancel-button]:hidden"
						)}
						defaultValue={q}
						id="directory-q"
						// A new search makes a new field: the browser keeps typed
						// words in the old one, whatever its starting value.
						key={q ?? ""}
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
							href={directoryHref({ type: type.id, view, category, sort })}
						>
							<X className="size-3.5" />
						</Link>
					)}
				</form>
			</div>
			{/* On a phone the categories open in a bottom drawer; from 640px up
			    they are a row of pills. */}
			{(categories.length > 0 || category) && (
				<DirectoryCategoryDrawer
					className="max-w-full sm:hidden"
					options={[
						{
							href: directoryHref({ type: type.id, q, sort }),
							label: "Every category",
							on: !category,
						},
						...categories.map((name) => ({
							href: directoryHref({ type: type.id, category: name, q, sort }),
							label: name,
							on: name === category,
						})),
					]}
				/>
			)}
			{(categories.length > 0 || category) && (
				<ChipRow
					active={category}
					className="hidden gap-1.5 sm:flex sm:flex-wrap"
					label="Filter by category"
				>
					<Link
						aria-current={category ? undefined : "page"}
						className={pillClass(!category, "h-8 px-3.5 text-[13px]")}
						href={directoryHref({ type: type.id, q, sort })}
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
									sort,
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
