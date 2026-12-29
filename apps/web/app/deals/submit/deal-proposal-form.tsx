"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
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
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { apiBase } from "@/src/lib/api-base";
import {
	type DealFormState,
	dealFormProblems,
	initialDealForm,
	moveDealForm,
} from "@/src/lib/deal-owner-form";
import {
	type DealProposals,
	merchantProblems,
	moveToCampaign,
	type ProposalCampaign,
	type ProposalMerchant,
	proposalBody,
	proposalContext,
} from "@/src/lib/deal-proposal";
import { DealFields, Field, HINT } from "./deal-submit-fields";

const FAILED = "The deal could not be saved. Try again.";
const NO_MERCHANT: ProposalMerchant = { name: "", url: "" };

interface Answer {
	error?: string;
	fields?: Record<string, string>;
	ok: boolean;
}

async function sendProposal(body: unknown): Promise<Answer> {
	try {
		const response = await fetch(`${apiBase()}/api/deals/propose`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
			credentials: "include",
		});
		if (response.ok) {
			return { ok: true };
		}
		if (response.status === 401) {
			return { ok: false, error: "You are signed out. Sign in and try again." };
		}
		const data = (await response.json()) as Omit<Answer, "ok">;
		return { ok: false, error: data.error ?? FAILED, fields: data.fields };
	} catch {
		return { ok: false, error: FAILED };
	}
}

function MerchantFields({
	errors,
	merchant,
	onChange,
}: {
	errors: Record<string, string>;
	merchant: ProposalMerchant;
	onChange: (merchant: ProposalMerchant) => void;
}) {
	return (
		<div className="grid gap-4 sm:grid-cols-2">
			<Field
				error={errors.merchantName}
				htmlFor="merchantName"
				label="Product or shop"
				required
			>
				<Input
					aria-invalid={Boolean(errors.merchantName)}
					id="merchantName"
					maxLength={80}
					onChange={(event) =>
						onChange({ ...merchant, name: event.target.value })
					}
					required
					value={merchant.name}
				/>
			</Field>
			<Field
				error={errors.merchantUrl}
				htmlFor="merchantUrl"
				label="Website"
				required
			>
				<Input
					aria-invalid={Boolean(errors.merchantUrl)}
					id="merchantUrl"
					maxLength={300}
					onChange={(event) =>
						onChange({ ...merchant, url: event.target.value })
					}
					placeholder="https://example.com"
					required
					type="url"
					value={merchant.url}
				/>
			</Field>
		</div>
	);
}

function CampaignPicker({
	campaign,
	campaigns,
	onPick,
}: {
	campaign: ProposalCampaign;
	campaigns: readonly ProposalCampaign[];
	onPick: (slug: string) => void;
}) {
	return (
		<Field
			hint={
				<>
					Runs <LocalTime format="dateTime" value={campaign.startsAt} /> to{" "}
					<LocalTime format="dateTime" value={campaign.endsAt} />,{" "}
					<ViewerZoneName at={campaign.startsAt} />.
				</>
			}
			htmlFor="campaign"
			label="Sale"
			required
		>
			<NativeSelect
				className="w-full"
				id="campaign"
				onChange={(event) => onPick(event.target.value)}
				value={campaign.slug}
			>
				{campaigns.map((option) => (
					<NativeSelectOption key={option.slug} value={option.slug}>
						{option.name}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</Field>
	);
}

/** Loaded only while at least one sale takes deals. */
export function DealProposalForm({
	campaign: asked,
	overview,
}: {
	campaign?: string;
	overview: DealProposals;
}) {
	const router = useRouter();
	const { zone } = useTimeZone();
	const { campaigns } = overview;
	const [slug, setSlug] = useState(asked);
	const [merchant, setMerchant] = useState(NO_MERCHANT);
	const [form, setForm] = useState<DealFormState | null>(null);
	const [formZone, setFormZone] = useState(zone);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [saved, setSaved] = useState(false);
	if (zone !== formZone) {
		// The zone changed while the form was open: keep the same instants.
		setFormZone(zone);
		if (form) {
			setForm(moveDealForm(form, formZone, zone));
		}
	}

	const campaign =
		campaigns.find((option) => option.slug === slug) ?? campaigns[0];
	if (!campaign) {
		return null;
	}
	const context = proposalContext(overview, campaign, merchant);
	const state = form ?? initialDealForm(context);

	function pickCampaign(next: string) {
		const picked = campaigns.find((option) => option.slug === next);
		if (picked) {
			setSlug(next);
			setForm(
				moveToCampaign(state, proposalContext(overview, picked, merchant))
			);
			setErrors({});
			setFormError(null);
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!campaign) {
			return;
		}
		setFormError(null);
		const problems = {
			...merchantProblems(merchant),
			...dealFormProblems(state, context, zone),
		};
		setErrors(problems);
		if (Object.keys(problems).length > 0) {
			setFormError("Check the marked fields.");
			return;
		}
		setSubmitting(true);
		const answer = await sendProposal(
			proposalBody(campaign.slug, merchant, state, zone)
		);
		setSubmitting(false);
		if (answer.ok) {
			setSaved(true);
			// The list of own proposals and the places left come from the server.
			router.refresh();
			return;
		}
		setErrors(answer.fields ?? {});
		setFormError(answer.error ?? FAILED);
	}

	function another() {
		setSaved(false);
		setForm(null);
	}

	if (saved) {
		return (
			<Card>
				<CardHeader>
					<CardTitle>Your deal is sent in</CardTitle>
					<CardDescription>
						We check it before it goes live on the {campaign.name} page. You can
						see where it stands below.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Button onClick={another} type="button" variant="outline">
						Propose another deal
					</Button>
				</CardContent>
			</Card>
		);
	}

	return (
		<Card>
			<CardContent className="pt-6">
				<form className="space-y-4" noValidate onSubmit={submit}>
					<CampaignPicker
						campaign={campaign}
						campaigns={campaigns}
						onPick={pickCampaign}
					/>
					{campaign.remaining <= 0 ? (
						<p className="text-foreground/80 text-sm">
							You already proposed {campaign.submitted} deals for this sale,
							which is the most one member can propose.
						</p>
					) : (
						<>
							<DealFields
								context={context}
								errors={errors}
								merchantFields={
									<MerchantFields
										errors={errors}
										merchant={merchant}
										onChange={setMerchant}
									/>
								}
								onChange={(patch) => setForm({ ...state, ...patch })}
								state={state}
							/>
							<p className={HINT}>
								Only send in a deal that shoppers can use. A deal we cannot
								check does not go live.
							</p>
							{formError && (
								<p className="text-destructive text-sm" role="alert">
									{formError}
								</p>
							)}
							<Button className="w-full" disabled={submitting} type="submit">
								{submitting ? "Sending" : "Send in this deal"}
							</Button>
						</>
					)}
				</form>
			</CardContent>
		</Card>
	);
}
