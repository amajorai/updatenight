"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { useSearchParams } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { PageHeader } from "@/src/components/page-header";
import {
	countryChoices,
	countryLabel,
	type DealFormContext,
	type DealFormState,
	type DealKind,
	type DealSlotOffer,
	dealFormBody,
	dealFormProblems,
	formatCampaignInstant,
	initialDealForm,
	isoToLocalInput,
	refusalMessage,
	slotPriceLabel,
} from "@/src/lib/deal-owner-form";

const API = process.env.NEXT_PUBLIC_SERVER_URL;
const SHELL = "container mx-auto max-w-xl px-4 py-12";
const LABEL = "font-medium text-foreground text-sm";
const HINT = "text-foreground/60 text-xs";

type Loaded =
	| { state: "loading" }
	| { reason?: string; state: "refused" }
	| { context: DealFormContext; state: "ready" };

interface SavedDeal {
	id: string;
}

function Notice({ title, children }: { children: ReactNode; title: string }) {
	return (
		<div className={SHELL}>
			<Card>
				<CardHeader>
					<CardTitle>{title}</CardTitle>
					<CardDescription>{children}</CardDescription>
				</CardHeader>
			</Card>
		</div>
	);
}

function Field({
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

async function postJson(
	path: string,
	body: unknown
): Promise<{ data: Record<string, unknown>; ok: boolean; status: number }> {
	const response = await fetch(`${API}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		// The form link is the only key: no cookie is sent, and the address
		// of this page (it holds the token) is not passed on.
		credentials: "omit",
		referrerPolicy: "no-referrer",
		cache: "no-store",
	});
	const data = (await response.json().catch(() => ({}))) as Record<
		string,
		unknown
	>;
	return { ok: response.ok, status: response.status, data };
}

function SlotOffers({
	deal,
	offers,
	token,
}: {
	deal: SavedDeal;
	offers: DealSlotOffer[];
	token: string;
}) {
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	async function buy(offer: DealSlotOffer) {
		setBusy(offer.slot);
		setError(null);
		try {
			const result = await postJson("/api/sponsorships/checkout", {
				slot: offer.slot,
				token,
				...(offer.per === "campaign" ? { dealId: deal.id } : {}),
			});
			const url = result.data.url;
			if (result.ok && typeof url === "string") {
				window.location.assign(url);
				return;
			}
			setError(
				typeof result.data.error === "string"
					? result.data.error
					: "Checkout could not be started."
			);
		} catch {
			setError("Checkout could not be started.");
		}
		setBusy(null);
	}

	if (offers.length === 0) {
		return null;
	}
	return (
		<Card>
			<CardHeader>
				<CardTitle>Move your deal up</CardTitle>
				<CardDescription>
					Listing stays free. A paid spot shows your deal above the free ones
					once it is live.
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3">
				{offers.map((offer) => (
					<div
						className="flex flex-wrap items-center justify-between gap-3"
						key={offer.slot}
					>
						<div className="min-w-0">
							<p className="font-medium text-foreground text-sm">
								{offer.name}
							</p>
							<p className={HINT}>{slotPriceLabel(offer)}</p>
						</div>
						<Button
							disabled={busy !== null}
							onClick={() => buy(offer)}
							type="button"
							variant="outline"
						>
							{busy === offer.slot ? "Opening checkout" : "Buy"}
						</Button>
					</div>
				))}
				{error && (
					<p className="text-destructive text-sm" role="alert">
						{error}
					</p>
				)}
			</CardContent>
		</Card>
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

function DealFields({
	context,
	errors,
	onChange,
	state,
}: {
	context: DealFormContext;
	errors: Record<string, string>;
	onChange: (patch: Partial<DealFormState>) => void;
	state: DealFormState;
}) {
	const { campaign, limits, merchant } = context;
	const min = isoToLocalInput(campaign.startsAt);
	const max = isoToLocalInput(campaign.endsAt);
	return (
		<>
			<div className="grid gap-4 sm:grid-cols-2">
				<Field htmlFor="merchantName" label="Merchant">
					<Input disabled id="merchantName" readOnly value={merchant.name} />
				</Field>
				<Field htmlFor="merchantUrl" label="Website">
					<Input disabled id="merchantUrl" readOnly value={merchant.url} />
				</Field>
			</div>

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
				Leave both empty to run for the whole campaign. Times are in your own
				time zone and must lie inside the campaign.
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

function PaidNotice() {
	return (
		<Notice title="Payment received">
			Thank you. Your deal moves up as soon as the payment is confirmed, which
			takes a minute or two. You do not need to do anything else.
		</Notice>
	);
}

export function DealSubmitForm() {
	const searchParams = useSearchParams();
	const token = searchParams.get("token") ?? "";
	const paid = searchParams.get("paid") === "1";

	const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
	const [form, setForm] = useState<DealFormState | null>(null);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [saved, setSaved] = useState<SavedDeal | null>(null);

	useEffect(() => {
		if (!token) {
			return;
		}
		let stale = false;
		postJson("/api/deals/submit/context", { token })
			.then((result) => {
				if (stale) {
					return;
				}
				if (!result.ok) {
					setLoaded({
						state: "refused",
						reason:
							typeof result.data.reason === "string"
								? result.data.reason
								: undefined,
					});
					return;
				}
				const context = result.data as unknown as DealFormContext;
				setLoaded({ state: "ready", context });
				setForm(initialDealForm(context));
			})
			.catch(() => {
				if (!stale) {
					setLoaded({ state: "refused", reason: "unavailable" });
				}
			});
		return () => {
			stale = true;
		};
	}, [token]);

	if (!token) {
		if (paid) {
			return <PaidNotice />;
		}
		const message = refusalMessage("invalid");
		return <Notice title={message.title}>{message.text}</Notice>;
	}
	if (loaded.state === "loading") {
		return <Notice title="Loading your form">One moment.</Notice>;
	}
	if (loaded.state === "refused") {
		const message = refusalMessage(loaded.reason);
		return <Notice title={message.title}>{message.text}</Notice>;
	}
	const { context } = loaded;
	const state = form ?? initialDealForm(context);

	function change(patch: Partial<DealFormState>) {
		setForm({ ...state, ...patch });
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		setFormError(null);
		const problems = dealFormProblems(state, context);
		setErrors(problems);
		if (Object.keys(problems).length > 0) {
			setFormError("Check the marked fields.");
			return;
		}
		setSubmitting(true);
		try {
			const result = await postJson(
				"/api/deals/submit",
				dealFormBody(token, state)
			);
			if (result.ok) {
				const deal = result.data.deal as { id?: unknown } | undefined;
				setSaved({ id: typeof deal?.id === "string" ? deal.id : "" });
				return;
			}
			const fields = result.data.fields;
			if (fields && typeof fields === "object") {
				setErrors(fields as Record<string, string>);
			}
			if (
				result.data.reason === "invalid" ||
				result.data.reason === "expired"
			) {
				setLoaded({ state: "refused", reason: String(result.data.reason) });
				return;
			}
			setFormError(
				typeof result.data.error === "string"
					? result.data.error
					: "The deal could not be saved. Try again."
			);
		} catch {
			setFormError("The deal could not be saved. Try again.");
		} finally {
			setSubmitting(false);
		}
	}

	function another() {
		setSaved(null);
		setErrors({});
		setFormError(null);
		setForm(initialDealForm(context));
		setLoaded({
			state: "ready",
			context: {
				...context,
				submitted: context.submitted + 1,
				remaining: Math.max(0, context.remaining - 1),
			},
		});
	}

	if (saved) {
		return (
			<div className={`${SHELL} space-y-4`}>
				<Card>
					<CardHeader>
						<CardTitle>Your deal is saved</CardTitle>
						<CardDescription>
							We check every deal before it goes live on the{" "}
							{context.campaign.name} page. You do not need to do anything else.
						</CardDescription>
					</CardHeader>
					{context.remaining > 1 && (
						<CardContent>
							<Button onClick={another} type="button" variant="outline">
								List another deal
							</Button>
						</CardContent>
					)}
				</Card>
				{saved.id && (
					<SlotOffers deal={saved} offers={context.slots} token={token} />
				)}
			</div>
		);
	}

	const full = context.remaining <= 0;
	return (
		<div className={SHELL}>
			<div className="mb-6">
				<PageHeader
					eyebrow={context.campaign.name}
					subtitle={`Free to list. Runs ${formatCampaignInstant(context.campaign.startsAt)} to ${formatCampaignInstant(context.campaign.endsAt)}, Singapore time.`}
					title={`List your ${context.campaign.name} deal`}
				/>
			</div>

			{paid && (
				<p className="mb-4 text-foreground/80 text-sm" role="status">
					Payment received. Your deal moves up once the payment is confirmed.
				</p>
			)}

			<Card>
				<CardContent className="pt-6">
					{full ? (
						<p className="text-foreground/80 text-sm">
							You already listed {context.submitted} deals for this campaign,
							which is the most one merchant can list.
						</p>
					) : (
						<form className="space-y-4" noValidate onSubmit={submit}>
							<DealFields
								context={context}
								errors={errors}
								onChange={change}
								state={state}
							/>

							<div className="flex items-start gap-2 pt-2">
								<Checkbox
									checked={state.inviteMe}
									className="mt-0.5"
									id="inviteMe"
									onCheckedChange={(checked) =>
										change({ inviteMe: checked === true })
									}
								/>
								<Label
									className="cursor-pointer font-normal text-foreground/80 text-sm"
									htmlFor="inviteMe"
								>
									Invite me to future sales on Update Night
								</Label>
							</div>

							<p className={HINT}>
								By listing a deal you agree that Update Night may email this
								business address about your listing and this campaign. Every
								email has an unsubscribe link that works at once.
							</p>

							{formError && (
								<p className="text-destructive text-sm" role="alert">
									{formError}
								</p>
							)}

							<Button className="w-full" disabled={submitting} type="submit">
								{submitting ? "Saving" : "List this deal"}
							</Button>
						</form>
					)}
				</CardContent>
			</Card>
		</div>
	);
}
