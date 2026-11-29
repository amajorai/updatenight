"use client";

import type { DealKind } from "@updatenight/types/deals";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CountryPicker } from "@/src/components/deals/country-picker";
import {
	type CampaignView,
	DEAL_KIND_LABELS,
	dealsHref,
	type DealFilters as Filters,
	toDealKind,
} from "@/src/lib/deals";

function categoryLabel(slug: string): string {
	const words = slug.replaceAll("-", " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Campaign, country, kind and category filters. Every change navigates to
 * the matching /deals URL, so the server renders the list and the URL can
 * be shared. A new filter starts again at the first page.
 */
export function DealFilters({
	campaigns,
	categories,
	countries,
	filters,
	kinds,
}: {
	campaigns: readonly CampaignView[];
	categories: readonly string[];
	countries: readonly string[];
	filters: Filters;
	kinds: readonly DealKind[];
}) {
	const router = useRouter();
	const [pending, startTransition] = useTransition();

	function update(change: Partial<Filters>) {
		const next: Filters = { ...filters, ...change, cursor: undefined };
		startTransition(() => {
			router.push(dealsHref(next), { scroll: false });
		});
	}

	const categoryOptions = [
		...new Set([
			...categories,
			...(filters.category ? [filters.category] : []),
		]),
	].sort();

	return (
		<form
			aria-busy={pending}
			aria-label="Filter deals"
			className="flex flex-wrap items-end gap-3"
			onSubmit={(event) => event.preventDefault()}
		>
			{campaigns.length > 1 && (
				<div className="grid gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="deals-campaign"
					>
						Campaign
					</label>
					<NativeSelect
						id="deals-campaign"
						onChange={(event) =>
							update({ campaign: event.target.value || undefined })
						}
						size="sm"
						value={filters.campaign ?? ""}
					>
						{campaigns.map((campaign) => (
							<NativeSelectOption key={campaign._id} value={campaign.slug}>
								{campaign.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
			)}

			<div className="grid gap-1">
				<label
					className="text-muted-foreground text-xs"
					htmlFor="deals-country"
				>
					Country
				</label>
				<CountryPicker
					extraCountries={countries}
					id="deals-country"
					onChange={(country) => update({ country })}
					value={filters.country}
				/>
			</div>

			{kinds.length > 1 && (
				<div className="grid gap-1">
					<label className="text-muted-foreground text-xs" htmlFor="deals-kind">
						Kind
					</label>
					<NativeSelect
						id="deals-kind"
						onChange={(event) =>
							update({ kind: toDealKind(event.target.value) })
						}
						size="sm"
						value={filters.kind ?? ""}
					>
						<NativeSelectOption value="">All kinds</NativeSelectOption>
						{kinds.map((kind) => (
							<NativeSelectOption key={kind} value={kind}>
								{DEAL_KIND_LABELS[kind]}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
			)}

			{categoryOptions.length > 0 && (
				<div className="grid gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="deals-category"
					>
						Category
					</label>
					<NativeSelect
						id="deals-category"
						onChange={(event) =>
							update({ category: event.target.value || undefined })
						}
						size="sm"
						value={filters.category ?? ""}
					>
						<NativeSelectOption value="">All categories</NativeSelectOption>
						{categoryOptions.map((slug) => (
							<NativeSelectOption key={slug} value={slug}>
								{categoryLabel(slug)}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
			)}
		</form>
	);
}
