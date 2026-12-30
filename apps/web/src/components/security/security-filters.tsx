"use client";

import {
	ADVISORY_ECOSYSTEM_LABELS,
	ADVISORY_ECOSYSTEMS,
	ADVISORY_SEVERITIES,
	ADVISORY_SEVERITY_LABELS,
} from "@updatenight/types/security-advisories";
import { Search, X } from "lucide-react";
import Link from "next/link";
import {
	PRIMARY_ACTION,
	pillClass,
} from "@/src/components/gallery/gallery-classes";
import { FilterMenu } from "@/src/components/jobs/job-filters";
import {
	hasSecurityFilters,
	SECURITY_PATH,
	SECURITY_QUERY_MAX,
	type SecurityFilters,
	securityHref,
} from "@/src/lib/security";

const ANY_SEVERITY = "Any severity";
const ANY_ECOSYSTEM = "Any ecosystem";

/**
 * The filters of the security page. The words go through a plain form and
 * the choices are links, so it all works before the page's script has loaded
 * and every filtered list has its own address.
 */
export function SecurityFilterBar({
	entryName,
	filters,
}: {
	/** The name of the entry in `filters`, for its pill. */
	entryName: string | null;
	filters: SecurityFilters;
}) {
	const { affected, ecosystem, entry, q, severity } = filters;
	return (
		<search className="block space-y-3" key={securityHref(filters)}>
			<form
				action={SECURITY_PATH}
				className="flex flex-col gap-2 sm:flex-row sm:items-center"
			>
				<label className="flex h-11 min-w-0 items-center gap-2.5 rounded-full bg-frame px-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-frame-hover sm:flex-1">
					<span className="sr-only">Search security incidents</span>
					<Search
						aria-hidden="true"
						className="size-4 shrink-0 text-foreground/40"
					/>
					<input
						className="w-full min-w-0 bg-transparent text-base outline-none placeholder:text-foreground/40 sm:text-[14px]"
						defaultValue={q}
						maxLength={SECURITY_QUERY_MAX}
						name="q"
						placeholder="Package, CVE number or word"
					/>
				</label>
				{severity && <input name="severity" type="hidden" value={severity} />}
				{ecosystem && (
					<input name="ecosystem" type="hidden" value={ecosystem} />
				)}
				{affected && <input name="affected" type="hidden" value="1" />}
				{entry && <input name="entry" type="hidden" value={entry} />}
				<button className={`${PRIMARY_ACTION} h-11`} type="submit">
					Search
				</button>
			</form>
			<div className="flex flex-wrap items-center gap-1.5">
				{entry && (
					<Link
						aria-label={`Only about ${entryName}. Remove this filter`}
						className={pillClass(true, "max-w-full shrink")}
						href={securityHref(filters, { entry: null })}
						scroll={false}
					>
						<span className="truncate">{entryName}</span>
						<X aria-hidden="true" className="size-4 shrink-0" />
					</Link>
				)}
				<FilterMenu
					active={severity !== null}
					choices={[
						{
							href: securityHref(filters, { severity: null }),
							label: ANY_SEVERITY,
							on: severity === null,
						},
						...ADVISORY_SEVERITIES.map((value) => ({
							href: securityHref(filters, { severity: value }),
							label: ADVISORY_SEVERITY_LABELS[value],
							on: severity === value,
						})),
					]}
					label={severity ? ADVISORY_SEVERITY_LABELS[severity] : ANY_SEVERITY}
					name="Severity"
				/>
				<FilterMenu
					active={ecosystem !== null}
					choices={[
						{
							href: securityHref(filters, { ecosystem: null }),
							label: ANY_ECOSYSTEM,
							on: ecosystem === null,
						},
						...ADVISORY_ECOSYSTEMS.map((value) => ({
							href: securityHref(filters, { ecosystem: value }),
							label: ADVISORY_ECOSYSTEM_LABELS[value],
							on: ecosystem === value,
						})),
					]}
					label={
						ecosystem ? ADVISORY_ECOSYSTEM_LABELS[ecosystem] : ANY_ECOSYSTEM
					}
					name="Ecosystem"
				/>
				<Link
					aria-current={affected ? "true" : undefined}
					className={pillClass(affected)}
					href={securityHref(filters, { affected: !affected })}
					scroll={false}
				>
					In our directory
				</Link>
				{hasSecurityFilters(filters) && (
					<Link
						className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-foreground/50 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						href={SECURITY_PATH}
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
