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
import { Label } from "@updatenight/ui/components/label";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import {
	apiErrorText,
	RefusedError,
	refusedText,
} from "@/src/lib/sponsor-checkout";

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

export function OnboardForm() {
	const searchParams = useSearchParams();
	const token = searchParams.get("token") ?? "";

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

	function handleChange(
		e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
	) {
		const { name, value } = e.target;
		setForm((prev) => ({ ...prev, [name]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setSubmitError(null);
		if (!token) {
			const message = "Invalid or missing onboarding token.";
			setSubmitError(message);
			toast.error(message);
			return;
		}
		setSubmitting(true);
		try {
			const res = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/sponsorships/onboard`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ token, ...filledFields(form) }),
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

	if (!token) {
		return (
			<PageShell className="max-w-lg" width="narrow">
				<Card>
					<CardHeader>
						<CardTitle>Invalid link</CardTitle>
						<CardDescription>
							This setup link is missing its token. Open the page checkout sent
							you to after paying.
						</CardDescription>
					</CardHeader>
				</Card>
			</PageShell>
		);
	}

	if (done) {
		return (
			<PageShell className="max-w-lg" width="narrow">
				<Card>
					<CardHeader>
						<CardTitle>Thanks, we have your details</CardTitle>
						<CardDescription>
							We review every sponsorship within 24 hours. Questions go to
							hello@updatenight.com.
						</CardDescription>
					</CardHeader>
				</Card>
			</PageShell>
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
