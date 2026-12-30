"use client";

import {
	JOB_REMOTE,
	JOB_REMOTE_LABELS,
	JOB_ROLE_LABELS,
	JOB_ROLES,
} from "@updatenight/types/jobs";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { Check, ChevronDown, Search, X } from "lucide-react";
import Link from "next/link";
import {
	PRIMARY_ACTION,
	pillClass,
} from "@/src/components/gallery/gallery-classes";
import {
	hasJobFilters,
	JOB_FILTER_MAX,
	JOBS_PATH,
	type JobFilters,
	jobsHref,
} from "@/src/lib/jobs";

interface Choice {
	href: string;
	label: string;
	on: boolean;
}

/** One filter as a pill that names the choice and opens the others. */
export function FilterMenu({
	active,
	choices,
	label,
	name,
}: {
	active: boolean;
	choices: readonly Choice[];
	label: string;
	name: string;
}) {
	return (
		<DropDrawer>
			<DropDrawerTrigger
				aria-label={`${name}: ${label}`}
				className={pillClass(active, "group/filter cursor-pointer")}
			>
				{label}
				<ChevronDown
					aria-hidden="true"
					className="size-3.5 opacity-60 transition-transform duration-200 group-aria-expanded/filter:rotate-180"
				/>
			</DropDrawerTrigger>
			<DropDrawerContent align="start" aria-label={name} className="w-56">
				{choices.map((choice) => (
					<DropDrawerItem
						key={choice.label}
						render={
							<Link
								aria-current={choice.on ? "true" : undefined}
								href={choice.href}
								scroll={false}
							/>
						}
					>
						{choice.label}
						{choice.on && <Check aria-hidden="true" className="ml-auto" />}
					</DropDrawerItem>
				))}
			</DropDrawerContent>
		</DropDrawer>
	);
}

const TEXT_FILTERS = [
	{ label: "Search jobs", name: "q", placeholder: "Title, company or word" },
	{ label: "Place", name: "location", placeholder: "Place" },
	{ label: "Tool or language", name: "stack", placeholder: "Tool or language" },
] as const;

/**
 * The filters of the job board. The words go through a plain form and the
 * choices are links, so it all works before the page's script has loaded
 * and every filtered list has its own address.
 */
export function JobFilterBar({ filters }: { filters: JobFilters }) {
	return (
		<search className="block space-y-3" key={jobsHref(filters)}>
			<form
				action={JOBS_PATH}
				className="flex flex-col gap-2 sm:flex-row sm:items-center"
			>
				{TEXT_FILTERS.map((field) => (
					<label
						className={`flex h-11 min-w-0 items-center gap-2.5 rounded-full bg-frame px-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-frame-hover ${field.name === "q" ? "sm:flex-[1.6]" : "sm:flex-1"}`}
						key={field.name}
					>
						<span className="sr-only">{field.label}</span>
						{field.name === "q" && (
							<Search
								aria-hidden="true"
								className="size-4 shrink-0 text-foreground/40"
							/>
						)}
						<input
							className="w-full min-w-0 bg-transparent text-base outline-none placeholder:text-foreground/60 sm:text-[14px]"
							defaultValue={filters[field.name]}
							maxLength={JOB_FILTER_MAX[field.name]}
							name={field.name}
							placeholder={field.placeholder}
						/>
					</label>
				))}
				{filters.role && (
					<input name="role" type="hidden" value={filters.role} />
				)}
				{filters.remote && (
					<input name="remote" type="hidden" value={filters.remote} />
				)}
				<button className={`${PRIMARY_ACTION} h-11`} type="submit">
					Search
				</button>
			</form>
			<div className="flex flex-wrap items-center gap-1.5">
				<FilterMenu
					active={filters.role !== null}
					choices={[
						{
							href: jobsHref(filters, { role: null }),
							label: "Any role",
							on: filters.role === null,
						},
						...JOB_ROLES.map((role) => ({
							href: jobsHref(filters, { role }),
							label: JOB_ROLE_LABELS[role],
							on: filters.role === role,
						})),
					]}
					label={filters.role ? JOB_ROLE_LABELS[filters.role] : "Any role"}
					name="Role"
				/>
				<FilterMenu
					active={filters.remote !== null}
					choices={[
						{
							href: jobsHref(filters, { remote: null }),
							label: "Remote or not",
							on: filters.remote === null,
						},
						...JOB_REMOTE.map((remote) => ({
							href: jobsHref(filters, { remote }),
							label: JOB_REMOTE_LABELS[remote],
							on: filters.remote === remote,
						})),
					]}
					label={
						filters.remote ? JOB_REMOTE_LABELS[filters.remote] : "Remote or not"
					}
					name="Where you work"
				/>
				{hasJobFilters(filters) && (
					<Link
						className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						href={JOBS_PATH}
						scroll={false}
					>
						<X aria-hidden="true" className="size-4" />
						Clear
					</Link>
				)}
			</div>
		</search>
	);
}
