"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import { authClient } from "@/src/lib/auth-client";
import { submitBrandClaimAction } from "./actions";

interface Org {
	id: string;
	name: string;
	slug: string;
}

interface ClaimFormProps {
	publisherSlug: string;
}

export function ClaimForm({ publisherSlug }: ClaimFormProps) {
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
			const result = await submitBrandClaimAction(
				publisherSlug,
				selectedOrgId,
				note
			);
			if (!result.ok) {
				toast.error(result.error ?? "Failed to submit claim.");
				return;
			}
			toast.success("Claim submitted! We'll review it and get back to you.");
			router.push(`/publishers/${publisherSlug}`);
		} catch {
			// No answer: no connection, or this tab is from before a release.
			toast.error("Your claim was not sent. Please try again.", {
				description: "If it fails again, copy your note and reload the page.",
			});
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
					Publisher team
				</label>
				{orgsLoading && (
					<ContentSkeleton label="Loading your publisher teams">
						<div className="h-9 w-full rounded-3xl bg-frame" />
					</ContentSkeleton>
				)}
				{!orgsLoading && orgs.length === 0 && (
					<p className="text-foreground/60 text-sm">
						You don&apos;t have a publisher team yet.{" "}
						<a
							className="text-foreground underline underline-offset-2"
							href="/settings/organizations"
						>
							Create one first.
						</a>
					</p>
				)}
				{!orgsLoading && orgs.length > 0 && (
					<NativeSelect
						className="w-full"
						disabled={busy}
						id="org-select"
						onChange={(e) => setSelectedOrgId(e.target.value)}
						value={selectedOrgId}
					>
						{orgs.map((org) => (
							<NativeSelectOption key={org.id} value={org.id}>
								{org.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				)}
			</div>

			<div className="space-y-1.5">
				<label
					className="font-medium text-foreground text-sm"
					htmlFor="claim-note"
				>
					Note{" "}
					<span className="font-normal text-foreground/60">(optional)</span>
				</label>
				<Textarea
					className="min-h-20"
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
