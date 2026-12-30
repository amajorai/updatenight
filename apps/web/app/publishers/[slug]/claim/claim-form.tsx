"use client";

import { Button } from "@updatenight/ui/components/button";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/src/lib/auth-client";
import { submitBrandClaimAction } from "./actions";
import { ClaimTeamField } from "./claim-team-field";
import { type ClaimTeam, loadClaimTeams } from "./claim-teams";

interface ClaimFormProps {
	publisherSlug: string;
}

export function ClaimForm({ publisherSlug }: ClaimFormProps) {
	const router = useRouter();
	// Null when they could not be read.
	const [teams, setTeams] = useState<ClaimTeam[] | null>([]);
	const [selectedOrgId, setSelectedOrgId] = useState("");
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);

	const loadTeams = useCallback(async () => {
		setLoading(true);
		const found = await loadClaimTeams(() => authClient.organization.list());
		setTeams(found);
		setSelectedOrgId(found?.[0]?.id ?? "");
		setLoading(false);
	}, []);

	useEffect(() => {
		loadTeams();
	}, [loadTeams]);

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
				<ClaimTeamField
					disabled={busy}
					loading={loading}
					onChange={setSelectedOrgId}
					onRetry={loadTeams}
					teams={teams}
					value={selectedOrgId}
				/>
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

			<Button disabled={busy || loading || !selectedOrgId} type="submit">
				Submit claim request
			</Button>
		</form>
	);
}
