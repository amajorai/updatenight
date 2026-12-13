import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@updatenight/ui/components/button";
import { Label } from "@updatenight/ui/components/label";
import { PageHeader } from "@/components/page-header";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
	CardDescription,
} from "@updatenight/ui/components/card";
import { Input } from "@updatenight/ui/components/input";
import { Textarea } from "@updatenight/ui/components/textarea";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/sponsorships/onboard")({
	validateSearch: (s: Record<string, unknown>) => ({
		token: (s.token as string) ?? "",
	}),
	head: () => ({
		meta: [{ title: "Sponsorship Setup — Update Night" }],
	}),
	component: OnboardPage,
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FormState {
	companyName: string;
	websiteUrl: string;
	logoUrl: string;
	ctaText: string;
	ctaUrl: string;
	adCopy: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function OnboardPage() {
	const { token } = Route.useSearch();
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

	function handleChange(
		e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
	) {
		const { name, value } = e.target;
		setForm((prev) => ({ ...prev, [name]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!token) {
			toast.error("Invalid or missing onboarding token.");
			return;
		}
		setSubmitting(true);
		try {
			const res = await fetch(
				`${import.meta.env.VITE_SERVER_URL ?? ""}/api/sponsorships/onboard`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						token,
						// An empty field is not sent.
						...Object.fromEntries(
							Object.entries(form)
								.map(([key, value]) => [key, value.trim()])
								.filter(([, value]) => value !== ""),
						),
					}),
				},
			);
			if (!res.ok) {
				const err = (await res.json().catch(() => ({}))) as {
					error?: string;
					message?: string;
				};
				throw new Error(err.error ?? err.message ?? "Submission failed");
			}
			setDone(true);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Something went wrong");
		} finally {
			setSubmitting(false);
		}
	}

	if (!token) {
		return (
			<div className="container mx-auto max-w-lg px-4 py-12">
				<Card>
					<CardHeader>
						<CardTitle>Invalid link</CardTitle>
						<CardDescription>
							This setup link is missing its token. Open the page checkout sent
							you to after paying.
						</CardDescription>
					</CardHeader>
				</Card>
			</div>
		);
	}

	if (done) {
		return (
			<div className="container mx-auto max-w-lg px-4 py-12">
				<Card>
					<CardHeader>
						<CardTitle>Thanks, we have your details</CardTitle>
						<CardDescription>
							We review every sponsorship within 24 hours. Questions go to
							hello@updatenight.com.
						</CardDescription>
					</CardHeader>
				</Card>
			</div>
		);
	}

	return (
		<div className="container mx-auto max-w-lg px-4 py-12">
			<div className="mb-6">
				<PageHeader title="Sponsorship setup" subtitle="Fill in your details and we will review them within 24 hours." />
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
		</div>
	);
}
