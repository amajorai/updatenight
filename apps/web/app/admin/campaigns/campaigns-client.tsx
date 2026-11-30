"use client";

import type { CampaignStatus } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { CalendarPlus, Pencil } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import {
	type AdminCampaignRow,
	CAMPAIGN_STATUS_OPTIONS,
	type CampaignField,
	type CampaignFormValues,
	campaignToForm,
	DEAL_KIND_OPTIONS,
	type DealStatusCounts,
	dealFiltersToQuery,
	defaultCampaignReminders,
	EMPTY_CAMPAIGN_FORM,
	type FieldErrors,
	formatAdminDate,
	formatCountries,
	slugify,
	validateCampaignForm,
} from "@/src/lib/deals-admin";
import {
	createCampaignAction,
	fetchAdminCampaignsAction,
	updateCampaignAction,
} from "./actions";
import { CountryPicker, FieldError, KindPicker } from "./deal-pickers";

const STATUS_CLASS: Record<CampaignStatus, string> = {
	upcoming: "bg-foreground/5 text-foreground/60",
	open: "bg-emerald-500/10 text-emerald-600",
	closed: "bg-foreground/5 text-foreground/40",
};

const NO_COUNTS: DealStatusCounts = { draft: 0, expired: 0, published: 0 };

function kindLabels(kinds: readonly string[]): string {
	return DEAL_KIND_OPTIONS.filter((option) => kinds.includes(option.value))
		.map((option) => option.label)
		.join(", ");
}

interface CampaignEditorProps {
	creating: boolean;
	initial: CampaignFormValues;
	onCancel: () => void;
	onSubmit: (values: CampaignFormValues) => Promise<void>;
	saving: boolean;
}

function CampaignEditor({
	creating,
	initial,
	onCancel,
	onSubmit,
	saving,
}: CampaignEditorProps) {
	const [values, setValues] = useState(initial);
	const [slugTouched, setSlugTouched] = useState(!creating);
	const [errors, setErrors] = useState<FieldErrors<CampaignField>>({});
	const defaults = defaultCampaignReminders(values.startsAt);
	const submitLabel = creating ? "Create campaign" : "Save changes";

	function set<K extends keyof CampaignFormValues>(
		key: K,
		value: CampaignFormValues[K]
	) {
		setValues((current) => ({ ...current, [key]: value }));
	}

	function setName(name: string) {
		setValues((current) => ({
			...current,
			name,
			...(slugTouched ? {} : { slug: slugify(name) }),
		}));
	}

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const result = validateCampaignForm(values);
		if (!result.ok) {
			setErrors(result.errors);
			return;
		}
		setErrors({});
		await onSubmit(values);
	}

	function describedBy(field: CampaignField): string | undefined {
		return errors[field] ? `campaign-${field}-error` : undefined;
	}

	return (
		<form className="space-y-4" noValidate onSubmit={handleSubmit}>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="campaign-name"
					>
						Name
					</label>
					<Input
						aria-describedby={describedBy("name")}
						aria-invalid={Boolean(errors.name)}
						autoFocus
						id="campaign-name"
						maxLength={120}
						onChange={(event) => setName(event.target.value)}
						value={values.name}
					/>
					<FieldError id="campaign-name-error" message={errors.name} />
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="campaign-slug"
					>
						Slug (used in /deals links)
					</label>
					<Input
						aria-describedby={describedBy("slug")}
						aria-invalid={Boolean(errors.slug)}
						id="campaign-slug"
						maxLength={80}
						onChange={(event) => {
							setSlugTouched(true);
							set("slug", event.target.value);
						}}
						value={values.slug}
					/>
					<FieldError id="campaign-slug-error" message={errors.slug} />
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="text-muted-foreground text-xs"
					htmlFor="campaign-description"
				>
					Description (optional)
				</label>
				<Textarea
					id="campaign-description"
					maxLength={2000}
					onChange={(event) => set("description", event.target.value)}
					rows={3}
					value={values.description}
				/>
			</div>
			<p className="text-muted-foreground text-xs">
				Days are UTC. The end day counts in full.
			</p>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="campaign-startsAt"
					>
						Starts
					</label>
					<Input
						aria-describedby={describedBy("startsAt")}
						aria-invalid={Boolean(errors.startsAt)}
						id="campaign-startsAt"
						onChange={(event) => set("startsAt", event.target.value)}
						type="date"
						value={values.startsAt}
					/>
					<FieldError id="campaign-startsAt-error" message={errors.startsAt} />
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="campaign-endsAt"
					>
						Ends
					</label>
					<Input
						aria-describedby={describedBy("endsAt")}
						aria-invalid={Boolean(errors.endsAt)}
						id="campaign-endsAt"
						onChange={(event) => set("endsAt", event.target.value)}
						type="date"
						value={values.endsAt}
					/>
					<FieldError id="campaign-endsAt-error" message={errors.endsAt} />
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="campaign-inviteAt"
					>
						Invites go out{" "}
						{defaults.inviteAt ? `(default ${defaults.inviteAt})` : ""}
					</label>
					<Input
						aria-describedby={describedBy("inviteAt")}
						aria-invalid={Boolean(errors.inviteAt)}
						id="campaign-inviteAt"
						onChange={(event) => set("inviteAt", event.target.value)}
						type="date"
						value={values.inviteAt}
					/>
					<FieldError id="campaign-inviteAt-error" message={errors.inviteAt} />
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="campaign-reminderAt"
					>
						Reminders go out{" "}
						{defaults.reminderAt ? `(default ${defaults.reminderAt})` : ""}
					</label>
					<Input
						aria-describedby={describedBy("reminderAt")}
						aria-invalid={Boolean(errors.reminderAt)}
						id="campaign-reminderAt"
						onChange={(event) => set("reminderAt", event.target.value)}
						type="date"
						value={values.reminderAt}
					/>
					<FieldError
						id="campaign-reminderAt-error"
						message={errors.reminderAt}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<CountryPicker
					id="campaign-countries"
					invalid={Boolean(errors.countries)}
					legend="Countries"
					onChange={(countries) => set("countries", countries)}
					value={values.countries}
				/>
				<FieldError id="campaign-countries-error" message={errors.countries} />
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<KindPicker
						id="campaign-kinds"
						invalid={Boolean(errors.kinds)}
						legend="Kinds"
						onChange={(kinds) => set("kinds", kinds)}
						value={values.kinds}
					/>
					<FieldError id="campaign-kinds-error" message={errors.kinds} />
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="text-muted-foreground text-xs"
						htmlFor="campaign-status"
					>
						Status (the calendar job also moves it)
					</label>
					<NativeSelect
						className="w-full"
						id="campaign-status"
						onChange={(event) =>
							set("status", event.target.value as CampaignStatus)
						}
						value={values.status}
					>
						{CAMPAIGN_STATUS_OPTIONS.map((option) => (
							<NativeSelectOption key={option.value} value={option.value}>
								{option.label}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
			</div>
			<div className="flex justify-end gap-2 pt-2">
				<Button onClick={onCancel} type="button" variant="outline">
					Cancel
				</Button>
				<Button disabled={saving} type="submit">
					{saving ? "Saving..." : submitLabel}
				</Button>
			</div>
		</form>
	);
}

export function AdminCampaignsClient({
	initialCampaigns,
	initialDealCounts,
}: {
	initialCampaigns: AdminCampaignRow[];
	initialDealCounts: Record<string, DealStatusCounts>;
}) {
	const [campaigns, setCampaigns] = useState(initialCampaigns);
	const [editing, setEditing] = useState<AdminCampaignRow | null>(null);
	const [createOpen, setCreateOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	function closeEditor() {
		setCreateOpen(false);
		setEditing(null);
		setError(null);
	}

	async function submitCampaign(values: CampaignFormValues) {
		const result = validateCampaignForm(values);
		if (!result.ok) {
			return;
		}
		setSaving(true);
		setError(null);
		try {
			const response = editing
				? await updateCampaignAction(editing._id, result.value)
				: await createCampaignAction(result.value);
			if (!response.ok) {
				setError(response.error ?? "Could not save the campaign.");
				return;
			}
			setCampaigns(await fetchAdminCampaignsAction());
			toast.success(editing ? "Campaign updated" : "Campaign created");
			closeEditor();
		} finally {
			setSaving(false);
		}
	}

	const editorOpen = createOpen || editing !== null;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<PageHeader title="Deal campaigns" />
					<p className="mt-1 text-muted-foreground text-sm">
						The yearly sales that deals are collected for, with their invite and
						reminder days.
					</p>
				</div>
				<Button
					onClick={() => {
						setError(null);
						setCreateOpen(true);
					}}
					size="sm"
				>
					<CalendarPlus className="mr-1 size-4" />
					New campaign
				</Button>
			</div>

			<div className="overflow-hidden rounded-xl border border-foreground/10">
				<div className="flex items-center justify-between border-foreground/10 border-b px-4 py-3">
					<h2 className="font-medium text-sm">All campaigns</h2>
					<span className="text-muted-foreground text-xs">
						{campaigns.length} shown
					</span>
				</div>
				{campaigns.length === 0 ? (
					<EmptyState
						className="border-0"
						description="Create a campaign, then deals can be listed for it."
						title="No campaigns yet"
					/>
				) : (
					<div className="divide-y divide-foreground/10">
						{campaigns.map((campaign) => {
							const counts = initialDealCounts[campaign._id] ?? NO_COUNTS;
							return (
								<div
									className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center"
									key={campaign._id}
								>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											<h3 className="truncate font-medium text-sm">
												{campaign.name}
											</h3>
											<span className="font-mono text-[10px] text-foreground/50">
												{campaign.slug}
											</span>
											<span
												className={`rounded-full px-2 py-0.5 text-[10px] capitalize ${STATUS_CLASS[campaign.status] ?? STATUS_CLASS.upcoming}`}
											>
												{campaign.status}
											</span>
										</div>
										<p className="mt-1 text-muted-foreground text-xs">
											{formatAdminDate(campaign.startsAt)} to{" "}
											{formatAdminDate(campaign.endsAt)} · invites{" "}
											{formatAdminDate(campaign.inviteAt)} · reminders{" "}
											{formatAdminDate(campaign.reminderAt)}
										</p>
										<p className="mt-1 text-muted-foreground text-xs">
											{formatCountries(campaign.countries)} ·{" "}
											{kindLabels(campaign.kinds)}
										</p>
										<p className="mt-1 text-xs">
											<Link
												className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
												href={`/admin/deals${dealFiltersToQuery({ campaign: campaign._id })}`}
											>
												{counts.draft} draft · {counts.published} published ·{" "}
												{counts.expired} expired
											</Link>
										</p>
									</div>
									<div className="flex shrink-0 items-center gap-2">
										<Button
											onClick={() => {
												setError(null);
												setEditing(campaign);
											}}
											size="sm"
											variant="outline"
										>
											<Pencil className="mr-1 size-3.5" />
											Edit
										</Button>
									</div>
								</div>
							);
						})}
					</div>
				)}
			</div>

			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						closeEditor();
					}
				}}
				open={editorOpen}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>
							{editing ? "Edit campaign" : "Create a campaign"}
						</DialogTitle>
						<DialogDescription>
							Invites and reminders must go out before the start. Leave them
							empty for 30 and 7 days before.
						</DialogDescription>
					</DialogHeader>
					{error && (
						<p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm">
							{error}
						</p>
					)}
					{editorOpen && (
						<CampaignEditor
							creating={editing === null}
							initial={editing ? campaignToForm(editing) : EMPTY_CAMPAIGN_FORM}
							key={editing?._id ?? "new"}
							onCancel={closeEditor}
							onSubmit={submitCampaign}
							saving={saving}
						/>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}
