"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { ChipRow } from "@/src/components/directory/chip-row";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import {
	DIRECTORY_TYPES,
	type DirectorySort,
	type DirectoryTypeId,
	directoryHref,
	parseComponentsView,
	parseDirectorySort,
	parseDirectoryType,
} from "@/src/lib/directory";

type Counts = Partial<Record<DirectoryTypeId, number>>;

/** The counts of the last page, so the pills keep their width on the next. */
let lastCounts: Counts = {};

/** One pill per type of the Directory, with how many there are of it. */
export function DirectoryTypeRow({
	category,
	counts,
	q,
	sort,
	type,
}: {
	category?: string;
	counts: Counts;
	q?: string;
	sort?: DirectorySort;
	type: DirectoryTypeId;
}) {
	useEffect(() => {
		lastCounts = counts;
	}, [counts]);
	return (
		<ChipRow
			active={type}
			className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
			label="Filter by type"
			tabs
		>
			{DIRECTORY_TYPES.map((option) => {
				const on = option.id === type;
				const count = counts[option.id];
				return (
					<Link
						aria-current={on ? "page" : undefined}
						className={pillClass(on)}
						data-tab={option.id}
						href={directoryHref({ type: option.id, category, q, sort })}
						key={option.id}
						scroll={false}
					>
						{option.label}
						{count !== undefined && (
							<span className="tabular-nums opacity-70">
								{count.toLocaleString("en-US")}
							</span>
						)}
					</Link>
				);
			})}
		</ChipRow>
	);
}

/** The same row while the list of a type is on its way, from the address. */
export function DirectoryTypeRowLoading() {
	const params = useSearchParams();
	const read = (name: string) => params.get(name) ?? undefined;
	const type = parseDirectoryType(read("type")).id;
	const q = read("q");
	const view = parseComponentsView(type, read("view"));
	return (
		<DirectoryTypeRow
			category={read("category")}
			counts={lastCounts}
			q={q}
			sort={parseDirectorySort(type, view, read("sort"), q)}
			type={type}
		/>
	);
}
