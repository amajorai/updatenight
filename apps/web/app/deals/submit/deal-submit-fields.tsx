"use client";

import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import {
	useTimeZone,
	ViewerZoneName,
} from "@updatenight/ui/components/time-zone";
import {
	isoToZonedInput,
	zonedInputToIso,
} from "@updatenight/ui/lib/time-zone";
import type { ReactNode } from "react";
import {
	countryChoices,
	countryLabel,
	type DealFormContext,
	type DealFormState,
	type DealKind,
} from "@/src/lib/deal-owner-form";

const LABEL = "font-medium text-foreground text-sm";
export const HINT = "text-foreground/60 text-xs";

export function Field({
	children,
	error,
	hint,
	htmlFor,
	label,
	required,
}: {
	children: ReactNode;
	error?: string;
	hint?: ReactNode;
	htmlFor: string;
	label: string;
	required?: boolean;
}) {
	return (
		<div className="space-y-1.5">
			<Label className={LABEL} htmlFor={htmlFor}>
				{label}
				{required && <span className="text-destructive"> *</span>}
			</Label>
			{children}
			{hint && <p className={HINT}>{hint}</p>}
			{error && (
				<p className="text-destructive text-xs" role="alert">
					{error}
				</p>
			)}
		</div>
	);
}

function CountryPicker({
	choices,
	error,
	onChange,
	state,
}: {
	choices: string[];
	error?: string;
	onChange: (patch: Partial<DealFormState>) => void;
	state: DealFormState;
}) {
	function toggle(code: string) {
		const picked = state.countries.includes(code)
			? state.countries.filter((other) => other !== code)
			: [...state.countries, code];
		onChange({ countries: picked, worldwide: false });
	}
	return (
		<fieldset className="space-y-2">
			<legend className={LABEL}>
				Where the deal is valid<span className="text-destructive"> *</span>
			</legend>
			<div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
				<div className="flex items-center gap-2">
					<Checkbox
						checked={state.worldwide}
						id="country-WW"
						onCheckedChange={(checked) =>
							onChange({ worldwide: checked === true, countries: [] })
						}
					/>
					<Label
						className="cursor-pointer font-normal text-foreground/80 text-sm"
						htmlFor="country-WW"
					>
						Worldwide
					</Label>
				</div>
				{choices.map((code) => (
					<div className="flex items-center gap-2" key={code}>
						<Checkbox
							checked={!state.worldwide && state.countries.includes(code)}
							id={`country-${code}`}
							onCheckedChange={() => toggle(code)}
						/>
						<Label
							className="cursor-pointer font-normal text-foreground/80 text-sm"
							htmlFor={`country-${code}`}
						>
							{countryLabel(code)}
						</Label>
					</div>
				))}
			</div>
			{error && (
				<p className="text-destructive text-xs" role="alert">
					{error}
				</p>
			)}
		</fieldset>
	);
}

export function DealFields({
	context,
	errors,
	merchantFields,
	onChange,
	state,
}: {
	context: DealFormContext;
	errors: Record<string, string>;
	/** Inputs for the merchant; without them it is the one of the link. */
	merchantFields?: ReactNode;
	onChange: (patch: Partial<DealFormState>) => void;
	state: DealFormState;
}) {
	const { campaign, limits, merchant } = context;
	const { zone } = useTimeZone();
	const min = isoToZonedInput(campaign.startsAt, zone);
	const max = isoToZonedInput(campaign.endsAt, zone);
	return (
		<>
			{merchantFields ?? (
				<div className="grid gap-4 sm:grid-cols-2">
					<Field htmlFor="merchantName" label="Merchant">
						<Input disabled id="merchantName" readOnly value={merchant.name} />
					</Field>
					<Field htmlFor="merchantUrl" label="Website">
						<Input disabled id="merchantUrl" readOnly value={merchant.url} />
					</Field>
				</div>
			)}

			<Field
				error={errors.headline}
				hint={`What the shopper gets, in one line. Up to ${limits.headlineMax} characters.`}
				htmlFor="headline"
				label="Headline"
				required
			>
				<Input
					aria-invalid={Boolean(errors.headline)}
					id="headline"
					maxLength={limits.headlineMax}
					onChange={(event) => onChange({ headline: event.target.value })}
					placeholder="40% off every yearly plan"
					required
					value={state.headline}
				/>
			</Field>

			<div className="grid gap-4 sm:grid-cols-2">
				<Field
					error={errors.discountPercent}
					htmlFor="discountPercent"
					label="Discount in percent"
				>
					<Input
						aria-invalid={Boolean(errors.discountPercent)}
						id="discountPercent"
						inputMode="numeric"
						max={100}
						min={1}
						onChange={(event) =>
							onChange({ discountPercent: event.target.value })
						}
						placeholder="40"
						type="number"
						value={state.discountPercent}
					/>
				</Field>
				<Field error={errors.code} htmlFor="code" label="Discount code">
					<Input
						aria-invalid={Boolean(errors.code)}
						autoCapitalize="characters"
						id="code"
						maxLength={limits.codeMax}
						onChange={(event) => onChange({ code: event.target.value })}
						placeholder="SAVE40"
						value={state.code}
					/>
				</Field>
			</div>

			{campaign.kinds.length !== 1 && (
				<Field error={errors.kind} htmlFor="kind" label="Kind" required>
					<NativeSelect
						aria-invalid={Boolean(errors.kind)}
						className="w-full"
						id="kind"
						onChange={(event) =>
							onChange({ kind: event.target.value as DealKind | "" })
						}
						value={state.kind}
					>
						<NativeSelectOption value="">Choose one</NativeSelectOption>
						<NativeSelectOption value="software">Software</NativeSelectOption>
						<NativeSelectOption value="shop">Shop</NativeSelectOption>
					</NativeSelect>
				</Field>
			)}

			<CountryPicker
				choices={countryChoices(campaign.countries)}
				error={errors.countries}
				onChange={onChange}
				state={state}
			/>

			<div className="grid gap-4 sm:grid-cols-2">
				<Field error={errors.startsAt} htmlFor="startsAt" label="Starts">
					<Input
						aria-invalid={Boolean(errors.startsAt)}
						id="startsAt"
						max={max}
						min={min}
						onChange={(event) => onChange({ startsAt: event.target.value })}
						type="datetime-local"
						value={state.startsAt}
					/>
				</Field>
				<Field error={errors.endsAt} htmlFor="endsAt" label="Ends">
					<Input
						aria-invalid={Boolean(errors.endsAt)}
						id="endsAt"
						max={max}
						min={min}
						onChange={(event) => onChange({ endsAt: event.target.value })}
						type="datetime-local"
						value={state.endsAt}
					/>
				</Field>
			</div>
			<p className={HINT}>
				Leave both empty to run for the whole campaign. Times are in{" "}
				<ViewerZoneName
					at={zonedInputToIso(state.startsAt, zone) ?? campaign.startsAt}
				/>{" "}
				and must lie inside the campaign.
			</p>

			<Field
				error={errors.dealUrl}
				hint={
					merchant.host
						? `An https link on ${merchant.host} or on your checkout provider.`
						: "An https link on your own site or on your checkout provider."
				}
				htmlFor="dealUrl"
				label="Link to the deal"
				required
			>
				<Input
					aria-invalid={Boolean(errors.dealUrl)}
					id="dealUrl"
					maxLength={limits.urlMax}
					onChange={(event) => onChange({ dealUrl: event.target.value })}
					placeholder={`https://${merchant.host ?? "example.com"}/pricing`}
					required
					type="url"
					value={state.dealUrl}
				/>
			</Field>
		</>
	);
}
