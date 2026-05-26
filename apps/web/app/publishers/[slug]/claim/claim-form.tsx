"use client";

import { Button } from "@updatenight/ui/components/button";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sileo } from "sileo";
import { authClient } from "@/src/lib/auth-client";
import { submitBrandClaimAction } from "./actions";

interface Org {
	id: string;
	name: string;
	slug: string;
}

interface ClaimFormProps {
	brandId: string;
	publisherSlug: string;
}

export function ClaimForm({ brandId, publisherSlug }: ClaimFormProps) {
	const router = useRouter();
	const [orgs, setOrgs] = useState<Org[]>([]);
	const [selectedOrgId, setSelectedOrgId] = useState("");
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [orgsLoading, setOrgsLoading] = useState(true);

	useEffect(() => {
		authClient.organization
			.list()
			.then((result) => {
				const list = (result.data ?? []) as Org[];
				setOrgs(list);
				if (list.length > 0) {
					setSelectedOrgId(list[0].id);
				}
			})
			.finally(() => setOrgsLoading(false));
	}, []);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!selectedOrgId) {
			return;
		}
		setBusy(true);
		try {
			const result = await submitBrandClaimAction(brandId, selectedOrgId, note);
			if (!result.ok) {
				sileo.error({ title: result.error ?? "Failed to submit claim." });
				return;
			}
			sileo.success({
				title: "Claim submitted! We'll review it and get back to you.",
			});
			router.push(`/publishers/${publisherSlug}`);
		} finally {
			setBusy(false);
		}
	}

	return (
		<form className="space-y-5" onSubmit={handleSubmit}>
			<div className="space-y-1.5">
				<label
					className="font-medium text-foreground text-sm"
					htmlFor="org-select"
				>
					Organization
				</label>
				{orgsLoading && (
					<div className="h-9 animate-pulse rounded-md bg-foreground/5" />
				)}
				{!orgsLoading && orgs.length === 0 && (
					<p className="text-foreground/50 text-sm">
						You don&apos;t have any organizations yet.{" "}
						<a
							className="text-foreground underline underline-offset-2"
							href="/settings/organizations"
						>
							Create one first.
						</a>
					</p>
				)}
				{!orgsLoading && orgs.length > 0 && (
					<select
						className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
						disabled={busy}
						id="org-select"
						onChange={(e) => setSelectedOrgId(e.target.value)}
						value={selectedOrgId}
					>
						{orgs.map((org) => (
							<option key={org.id} value={org.id}>
								{org.name}
							</option>
						))}
					</select>
				)}
			</div>

			<div className="space-y-1.5">
				<label
					className="font-medium text-foreground text-sm"
					htmlFor="claim-note"
				>
					Note{" "}
					<span className="font-normal text-foreground/40">(optional)</span>
				</label>
				<textarea
					className="flex min-h-[80px] w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm"
					disabled={busy}
					id="claim-note"
					onChange={(e) => setNote(e.target.value)}
					placeholder="Tell us why you're claiming this publisher page…"
					value={note}
				/>
			</div>

			<Button disabled={busy || orgsLoading || !selectedOrgId} type="submit">
				Submit claim request
			</Button>
		</form>
	);
}
