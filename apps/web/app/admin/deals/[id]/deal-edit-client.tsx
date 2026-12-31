"use client";

import type { DealKind, DealStatus } from "@updatenight/types";
import { AdminPageHeader as PageHeader } from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import {
	LocalTime,
	useTimeZone,
	ViewerZoneName,
} from "@updatenight/ui/components/time-zone";
import { moveZonedInput, zonedInputToIso } from "@updatenight/ui/lib/time-zone";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";
import { toast } from "sonner";
import {
	type AdminCampaignRow,
	type AdminDealRow,
	changedDealPatch,
	DEAL_KIND_OPTIONS,
	DEAL_SOURCE_OPTIONS,
	DEAL_STATUS_OPTIONS,
	type DealField,
	type DealFormValues,
	type DealRejectStatus,
	dealToForm,
	FEATURED_LABELS,
	type FieldErrors,
	publicDealPreviewHref,
	validateDealForm,
} from "@/src/lib/deals-admin";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	CountryPicker,
	FieldError,
	FormAlert,
	focusFirstError,
} from "../../campaigns/deal-pickers";
import { bulkDealStatusAction, updateDealAction } from "../actions";

// The API may ask for a second step before it does these.
const guarded = guardActions({ bulkDealStatusAction, updateDealAction });

const LINK_CLASS =
	"inline-flex items-center gap-1 underline-offset-4 hover:underline focus-visible:underline";

function ReadOnlyRow({
	label,
	children,
}: {
	children: ReactNode;
	label: string;
}) {
	return (
		<div className="flex flex-col gap-0.5">
			<dt className="text-muted-foreground text-xs">{label}</dt>
			<dd className="break-all text-sm">{children}</dd>
		</div>
	);
}

function TextField({
	error,
	field,
	hint,
	label,
	maxLength,
	onChange,
	placeholder,
	type = "text",
	value,
}: {
	error?: string;
	field: DealField;
	hint?: string;
	label: string;
	maxLength?: number;
	onChange: (value: string) => void;
	placeholder?: string;
	type?: "datetime-local" | "number" | "text" | "url";
	value: string;
}) {
	const id = `deal-${field}`;
	const describedBy = [hint && `${id}-hint`, error && `${id}-error`]
		.filter(Boolean)
		.join(" ");
	return (
		<div className="flex flex-col gap-1">
			<label className="text-muted-foreground text-xs" htmlFor={id}>
				{label}
			</label>
			<Input
				aria-describedby={describedBy || undefined}
				aria-invalid={Boolean(error)}
				id={id}
				maxLength={maxLength}
				onChange={(event) => onChange(event.target.value)}
				placeholder={placeholder}
				type={type}
				value={value}
			/>
			{hint ? (
				<p className="text-muted-foreground text-xs" id={`${id}-hint`}>
					{hint}
				</p>
			) : null}
			<FieldError id={`${id}-error`} message={error} />
		</div>
	);
}

function sourceLabel(source: string): string {
	return (
		DEAL_SOURCE_OPTIONS.find((option) => option.value === source)?.label ??
		source
	);
}

export function DealEditClient({
	campaign,
	initialDeal,
}: {
	campaign: AdminCampaignRow | null;
	initialDeal: AdminDealRow;
}) {
	const [deal, setDeal] = useState(initialDeal);
	const { zone } = useTimeZone();
	const [formZone, setFormZone] = useState(zone);
	const [values, setValues] = useState<DealFormValues>(() =>
		dealToForm(initialDeal, zone)
	);
	if (zone !== formZone) {
		// The zone changed while the form was open: keep the same instants.
		setFormZone(zone);
		setValues({
			...values,
			endsAt: moveZonedInput(values.endsAt, formZone, zone),
			startsAt: moveZonedInput(values.startsAt, formZone, zone),
		});
	}
	const [errors, setErrors] = useState<FieldErrors<DealField>>({});
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	function set<K extends keyof DealFormValues>(
		key: K,
		value: DealFormValues[K]
	) {
		setValues((current) => ({ ...current, [key]: value }));
	}

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const result = validateDealForm(values, zone);
		if (!result.ok) {
			setErrors(result.errors);
			focusFirstError(event.currentTarget);
			return;
		}
		setErrors({});
		setError(null);
		setSaving(true);
		try {
			const changes = changedDealPatch(deal, values, result.value, zone);
			if (Object.keys(changes).length === 0) {
				toast.success("Deal saved");
				return;
			}
			const response = await guarded.updateDealAction(deal._id, changes);
			if (!response.ok) {
				setError(response.error ?? "Could not save the deal.");
				return;
			}
			if (response.deal) {
				setDeal(response.deal);
				setValues(dealToForm(response.deal, zone));
			}
			toast.success("Deal saved");
		} finally {
			setSaving(false);
		}
	}

	async function reject(status: DealRejectStatus) {
		setSaving(true);
		setError(null);
		try {
			const result = await guarded.bulkDealStatusAction([deal._id], status);
			if (!result.ok) {
				setError("Could not reject the deal. Try again.");
				return;
			}
			setDeal((current) => ({ ...current, status }));
			set("status", status);
			toast.success(
				status === "draft" ? "Rejected to draft" : "Rejected as expired"
			);
		} finally {
			setSaving(false);
		}
	}

	const previewHref = publicDealPreviewHref(deal, campaign?.slug);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-6">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex flex-col gap-2">
					<Link
						className={`text-muted-foreground text-sm ${LINK_CLASS}`}
						href="/admin/deals"
					>
						<ArrowLeft className="size-3.5" />
						All deals
					</Link>
					<PageHeader subtitle={deal.headline} title={deal.merchantName} />
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						disabled={saving}
						onClick={() => reject("draft")}
						size="sm"
						type="button"
						variant="secondary"
					>
						Reject to draft
					</Button>
					<Button
						disabled={saving}
						onClick={() => reject("expired")}
						size="sm"
						type="button"
						variant="secondary"
					>
						Reject as expired
					</Button>
				</div>
			</div>

			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
				<form className="space-y-4" noValidate onSubmit={handleSubmit}>
					<FormAlert message={error} />
					<div className="grid gap-4 sm:grid-cols-2">
						<TextField
							error={errors.merchantName}
							field="merchantName"
							label="Merchant name"
							maxLength={300}
							onChange={(value) => set("merchantName", value)}
							value={values.merchantName}
						/>
						<TextField
							error={errors.merchantUrl}
							field="merchantUrl"
							label="Merchant website"
							onChange={(value) => set("merchantUrl", value)}
							type="url"
							value={values.merchantUrl}
						/>
					</div>
					<TextField
						error={errors.headline}
						field="headline"
						label="Headline"
						maxLength={140}
						onChange={(value) => set("headline", value)}
						value={values.headline}
					/>
					<div className="grid gap-4 sm:grid-cols-3">
						<TextField
							error={errors.discountPercent}
							field="discountPercent"
							hint="Empty when the deal has no single percentage."
							label="Discount (%)"
							onChange={(value) => set("discountPercent", value)}
							type="number"
							value={values.discountPercent}
						/>
						<TextField
							error={errors.code}
							field="code"
							label="Code (optional)"
							maxLength={40}
							onChange={(value) => set("code", value)}
							value={values.code}
						/>
						<TextField
							error={errors.category}
							field="category"
							label="Category slug (optional)"
							maxLength={300}
							onChange={(value) => set("category", value)}
							value={values.category}
						/>
					</div>
					<div className="grid gap-4 sm:grid-cols-2">
						<TextField
							error={errors.dealUrl}
							field="dealUrl"
							label="Deal link"
							onChange={(value) => set("dealUrl", value)}
							type="url"
							value={values.dealUrl}
						/>
						<TextField
							error={errors.affiliateUrl}
							field="affiliateUrl"
							label="Affiliate link (optional)"
							onChange={(value) => set("affiliateUrl", value)}
							type="url"
							value={values.affiliateUrl}
						/>
					</div>
					<p className="text-muted-foreground text-xs">
						Times are in{" "}
						<ViewerZoneName at={zonedInputToIso(values.startsAt, zone)} />.
					</p>
					<div className="grid gap-4 sm:grid-cols-2">
						<TextField
							error={errors.startsAt}
							field="startsAt"
							label="Starts"
							onChange={(value) => set("startsAt", value)}
							type="datetime-local"
							value={values.startsAt}
						/>
						<TextField
							error={errors.endsAt}
							field="endsAt"
							label="Ends"
							onChange={(value) => set("endsAt", value)}
							type="datetime-local"
							value={values.endsAt}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<CountryPicker
							id="deal-countries"
							invalid={Boolean(errors.countries)}
							legend="Countries"
							onChange={(countries) => set("countries", countries)}
							value={values.countries}
						/>
						<FieldError id="deal-countries-error" message={errors.countries} />
					</div>
					<div className="grid gap-4 sm:grid-cols-2">
						<div className="flex flex-col gap-1">
							<label
								className="text-muted-foreground text-xs"
								htmlFor="deal-kind"
							>
								Kind
							</label>
							<NativeSelect
								aria-describedby={errors.kind ? "deal-kind-error" : undefined}
								aria-invalid={Boolean(errors.kind)}
								className="w-full"
								id="deal-kind"
								onChange={(event) =>
									set("kind", event.target.value as DealKind)
								}
								value={values.kind}
							>
								{DEAL_KIND_OPTIONS.map((option) => (
									<NativeSelectOption key={option.value} value={option.value}>
										{option.label}
									</NativeSelectOption>
								))}
							</NativeSelect>
							<FieldError id="deal-kind-error" message={errors.kind} />
						</div>
						<div className="flex flex-col gap-1">
							<label
								className="text-muted-foreground text-xs"
								htmlFor="deal-status"
							>
								Status
							</label>
							<NativeSelect
								aria-describedby={errors.status ? "status-error" : undefined}
								aria-invalid={Boolean(errors.status)}
								className="w-full"
								id="deal-status"
								onChange={(event) =>
									set("status", event.target.value as DealStatus)
								}
								value={values.status}
							>
								{DEAL_STATUS_OPTIONS.map((option) => (
									<NativeSelectOption key={option.value} value={option.value}>
										{option.label}
									</NativeSelectOption>
								))}
							</NativeSelect>
							<FieldError id="status-error" message={errors.status} />
						</div>
					</div>
					<div className="flex justify-end gap-2 pt-2">
						<Button
							disabled={saving}
							onClick={() => {
								setValues(dealToForm(deal, zone));
								setErrors({});
								setError(null);
							}}
							type="button"
							variant="secondary"
						>
							Undo changes
						</Button>
						<Button disabled={saving} type="submit">
							{saving ? "Saving..." : "Save deal"}
						</Button>
					</div>
				</form>

				<aside
					aria-labelledby="deal-check"
					className="flex flex-col gap-4 rounded-2xl bg-foreground/[0.035] p-5"
				>
					<h2 className="font-medium text-sm" id="deal-check">
						Check and preview
					</h2>
					<dl className="flex flex-col gap-3">
						{deal.sourcePageUrl ? (
							<ReadOnlyRow label="Found on (check the discount here)">
								<a
									className={LINK_CLASS}
									href={deal.sourcePageUrl}
									rel="noopener noreferrer nofollow"
									target="_blank"
								>
									{deal.sourcePageUrl}
									<ExternalLink className="size-3.5 shrink-0" />
								</a>
							</ReadOnlyRow>
						) : null}
						<ReadOnlyRow label="Public card">
							<a
								className={LINK_CLASS}
								href={previewHref}
								rel="noopener noreferrer"
								target="_blank"
							>
								Open preview
								<ExternalLink className="size-3.5 shrink-0" />
							</a>
							<span className="mt-1 block text-muted-foreground text-xs">
								Only published deals inside their dates show there.
							</span>
						</ReadOnlyRow>
						<ReadOnlyRow label="Campaign">
							{campaign ? (
								<Link
									className={LINK_CLASS}
									href={`/admin/deals?campaign=${encodeURIComponent(campaign._id)}`}
								>
									{campaign.name}
								</Link>
							) : (
								"Unknown campaign"
							)}
						</ReadOnlyRow>
						<ReadOnlyRow label="Source">{sourceLabel(deal.source)}</ReadOnlyRow>
						<ReadOnlyRow label="Featured (set by payment)">
							{FEATURED_LABELS[deal.featured] ?? deal.featured}
						</ReadOnlyRow>
						<ReadOnlyRow label="Clicks">{deal.clicks ?? 0}</ReadOnlyRow>
						<ReadOnlyRow label="Created">
							<LocalTime
								fallback="None"
								format="dateTime"
								value={deal.createdAt}
							/>
						</ReadOnlyRow>
						<ReadOnlyRow label="Published">
							<LocalTime
								fallback="None"
								format="dateTime"
								value={deal.publishedAt}
							/>
						</ReadOnlyRow>
						{deal.rejectedAt ? (
							<ReadOnlyRow label="Rejected">
								<LocalTime format="dateTime" value={deal.rejectedAt} />
							</ReadOnlyRow>
						) : null}
					</dl>
				</aside>
			</div>
		</div>
	);
}
