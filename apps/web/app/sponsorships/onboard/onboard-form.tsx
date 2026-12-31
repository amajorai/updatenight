"use client";

import { needsEntry } from "@updatenight/config/sponsor-plans";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { apiBase } from "@/src/lib/api-base";
import {
	apiErrorText,
	RefusedError,
	refusedText,
} from "@/src/lib/sponsor-checkout";
import {
	loadSetup,
	type SetupLoad,
	type SponsorSetup,
	type ToolChoice,
	toolMissing,
} from "./setup";
import { TOOL_FIELD_ID, ToolField } from "./tool-field";

export interface FormState {
	adCopy: string;
	companyName: string;
	ctaText: string;
	ctaUrl: string;
	logoUrl: string;
	websiteUrl: string;
}

/** The fields that were filled in, trimmed. An empty field is not sent. */
export function filledFields(form: FormState): Partial<FormState> {
	return Object.fromEntries(
		Object.entries(form)
			.map(([key, value]) => [key, value.trim()] as const)
			.filter(([, value]) => value !== "")
	);
}

/** What the page says instead of the form. */
function Notice({ children, title }: { children: ReactNode; title: string }) {
	return (
		<PageShell className="max-w-lg" width="narrow">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1 className="[font-family:inherit] [letter-spacing:inherit]">
							{title}
						</h1>
					</CardTitle>
					<CardDescription>{children}</CardDescription>
				</CardHeader>
			</Card>
		</PageShell>
	);
}

function LoadingForm() {
	return (
		<PageShell className="max-w-lg" width="narrow">
			<div className="mb-6">
				<PageHeader title="Sponsorship setup" />
			</div>
			<Card>
				<CardContent className="space-y-4 pt-6" role="status">
					<span className="sr-only">Loading</span>
					<Skeleton className="h-14" />
					<Skeleton className="h-14" />
					<Skeleton className="h-14" />
					<Skeleton className="h-14" />
				</CardContent>
			</Card>
		</PageShell>
	);
}

export function OnboardForm() {
	const token = useSearchParams().get("token") ?? "";
	const [load, setLoad] = useState<SetupLoad>({ state: "loading" });

	const readSetup = useCallback(
		async (signal?: AbortSignal) => {
			setLoad({ state: "loading" });
			const next = await loadSetup({ base: apiBase(), signal, token });
			if (!signal?.aborted) {
				setLoad(next);
			}
		},
		[token]
	);

	useEffect(() => {
		if (!token) {
			return;
		}
		const controller = new AbortController();
		readSetup(controller.signal);
		return () => controller.abort();
	}, [readSetup, token]);

	if (!token) {
		return (
			<Notice title="Invalid link">
				This setup link is missing its token. Open the page checkout sent you to
				after paying.
			</Notice>
		);
	}
	if (load.state === "loading") {
		return <LoadingForm />;
	}
	if (load.state === "unknown") {
		return (
			<Notice title="Invalid link">
				We do not know this setup link. Open the page checkout sent you to after
				paying, or write to hello@updatenight.com.
			</Notice>
		);
	}
	if (load.state === "ended") {
		return (
			<Notice title="This sponsorship has ended">
				Its details can no longer be changed. Questions go to
				hello@updatenight.com.
			</Notice>
		);
	}
	if (load.state === "failed") {
		return (
			<PageShell className="max-w-lg" width="narrow">
				<Card>
					<CardHeader>
						<CardTitle>
							<h1 className="[font-family:inherit] [letter-spacing:inherit]">
								The form could not be loaded
							</h1>
						</CardTitle>
						<CardDescription>
							Your sponsorship is safe. Try again in a moment.
						</CardDescription>
					</CardHeader>
					<CardContent>
						<Button onClick={() => readSetup()} size="sm" type="button">
							Try again
						</Button>
					</CardContent>
				</Card>
			</PageShell>
		);
	}
	return <SetupForm key={token} setup={load.setup} token={token} />;
}

/** The form itself, once it is known what was bought. */
export function SetupForm({
	setup,
	token,
}: {
	setup: SponsorSetup;
	token: string;
}) {
	const [form, setForm] = useState<FormState>({
		companyName: "",
		websiteUrl: "",
		logoUrl: "",
		ctaText: "",
		ctaUrl: "",
		adCopy: "",
	});
	const [submitting, setSubmitting] = useState(false);
	const [done, setDone] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [tool, setTool] = useState<ToolChoice | null>(setup.entry);
	const [notListed, setNotListed] = useState(false);
	const [toolError, setToolError] = useState<string | null>(null);
	const asksTool = needsEntry(setup.slot);

	function handleChange(
		e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
	) {
		const { name, value } = e.target;
		setForm((prev) => ({ ...prev, [name]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setSubmitError(null);
		if (toolMissing(setup, tool, notListed)) {
			setToolError("Pick your tool from the list.");
			document.getElementById(TOOL_FIELD_ID)?.focus();
			return;
		}
		setSubmitting(true);
		try {
			const res = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/sponsorships/onboard`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						token,
						...filledFields(form),
						...(asksTool && tool ? { entryId: tool.id } : {}),
					}),
				}
			);
			if (!res.ok) {
				throw new RefusedError(
					await apiErrorText(res, "Submission failed. Please try again.")
				);
			}
			setDone(true);
		} catch (err) {
			const message = refusedText(err, "Submission failed. Please try again.");
			setSubmitError(message);
			toast.error(message);
		} finally {
			setSubmitting(false);
		}
	}

	if (done) {
		return (
			<Notice title="Thanks, we have your details">
				{asksTool && !tool
					? "Your place shows nothing until you pick your tool. Once it is on Update Night, open this link again and pick it. Questions go to hello@updatenight.com."
					: "We review every sponsorship within 24 hours. Questions go to hello@updatenight.com."}
			</Notice>
		);
	}

	return (
		<PageShell className="max-w-lg" width="narrow">
			<div className="mb-6">
				<PageHeader title="Sponsorship setup" />
			</div>

			<Card>
				<CardContent className="pt-6">
					<form className="space-y-4" onSubmit={handleSubmit}>
						{asksTool && (
							<ToolField
								error={toolError}
								notListed={notListed}
								onNotListed={(next) => {
									setNotListed(next);
									setToolError(null);
								}}
								onPick={(next) => {
									setTool(next);
									setToolError(null);
								}}
								setup={setup}
								tool={tool}
							/>
						)}

						<div className="space-y-1.5">
							<Label
								className="font-medium text-foreground text-sm"
								htmlFor="companyName"
							>
								Company Name <span className="text-destructive">*</span>
							</Label>
							<Input
								id="companyName"
								name="companyName"
								onChange={handleChange}
								placeholder="Acme Inc."
								required
								value={form.companyName}
							/>
						</div>

						<div className="space-y-1.5">
							<Label
								className="font-medium text-foreground text-sm"
								htmlFor="websiteUrl"
							>
								Website URL <span className="text-destructive">*</span>
							</Label>
							<Input
								id="websiteUrl"
								name="websiteUrl"
								onChange={handleChange}
								placeholder="https://acme.com"
								required
								type="url"
								value={form.websiteUrl}
							/>
						</div>

						<div className="space-y-1.5">
							<Label
								className="font-medium text-foreground text-sm"
								htmlFor="logoUrl"
							>
								Logo URL
							</Label>
							<Input
								id="logoUrl"
								name="logoUrl"
								onChange={handleChange}
								placeholder="https://acme.com/logo.png"
								type="url"
								value={form.logoUrl}
							/>
						</div>

						<div className="space-y-1.5">
							<Label
								className="font-medium text-foreground text-sm"
								htmlFor="ctaText"
							>
								CTA Button Text
							</Label>
							<Input
								id="ctaText"
								name="ctaText"
								onChange={handleChange}
								placeholder="Try Free"
								value={form.ctaText}
							/>
						</div>

						<div className="space-y-1.5">
							<Label
								className="font-medium text-foreground text-sm"
								htmlFor="ctaUrl"
							>
								CTA URL
							</Label>
							<Input
								id="ctaUrl"
								name="ctaUrl"
								onChange={handleChange}
								placeholder="https://acme.com/try"
								type="url"
								value={form.ctaUrl}
							/>
						</div>

						<div className="space-y-1.5">
							<Label
								className="font-medium text-foreground text-sm"
								htmlFor="adCopy"
							>
								Ad Copy
							</Label>
							<Textarea
								id="adCopy"
								maxLength={150}
								name="adCopy"
								onChange={handleChange}
								placeholder="A line or two about your product"
								rows={3}
								value={form.adCopy}
							/>
							<p className="text-muted-foreground text-xs">
								{form.adCopy.length}/150 characters
							</p>
						</div>
						{submitError && (
							<p className="text-destructive text-sm" role="alert">
								{submitError}
							</p>
						)}

						<Button
							className="w-full"
							disabled={submitting}
							size="sm"
							type="submit"
						>
							{submitting ? "Submitting…" : "Submit"}
						</Button>
					</form>
				</CardContent>
			</Card>
		</PageShell>
	);
}
