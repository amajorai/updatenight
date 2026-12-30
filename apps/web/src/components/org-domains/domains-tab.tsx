"use client";

import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Input } from "@updatenight/ui/components/input";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
	PANEL,
	PANEL_ACTION_SOLID,
	PANEL_FIELD,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import {
	addDomain,
	checkDomainNow,
	listDomains,
	type OrgDomain,
	removeDomain,
} from "./domain-api";
import { DomainCard } from "./domain-card";

/**
 * The Domains tab of a team's settings: the domains the team proves it runs
 * (DNS TXT record, or a meta tag or file), each with its setup steps and a
 * Check now button. A verified domain gives the team's publisher pages on
 * it their Verified badge.
 */
export function DomainsTab({
	orgId,
	currentRole,
}: {
	orgId: string;
	currentRole: string;
}) {
	const canManage = currentRole === "owner" || currentRole === "admin";
	const [domains, setDomains] = useState<OrgDomain[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const [draft, setDraft] = useState("");
	const [adding, setAdding] = useState(false);
	const [checking, setChecking] = useState<string | null>(null);
	const { confirm, dialog } = useConfirm();

	const load = useCallback(() => {
		setLoadError(false);
		listDomains(orgId)
			.then(setDomains)
			.catch(() => setLoadError(true));
	}, [orgId]);

	useEffect(load, [load]);

	const replace = (next: OrgDomain) =>
		setDomains((list) =>
			(list ?? []).map((row) => (row._id === next._id ? next : row))
		);

	async function handleAdd(event: React.FormEvent) {
		event.preventDefault();
		if (!draft.trim()) {
			return;
		}
		setAdding(true);
		try {
			const created = await addDomain(orgId, draft.trim());
			setDomains((list) => [...(list ?? []), created]);
			setDraft("");
		} catch (error) {
			toast.error((error as Error).message);
		} finally {
			setAdding(false);
		}
	}

	async function handleCheck(row: OrgDomain) {
		setChecking(row._id);
		try {
			const { found, domain } = await checkDomainNow(orgId, row._id);
			replace(domain);
			if (found) {
				toast.success(`${domain.domain} is verified`);
			} else {
				toast.error(`No proof found on ${domain.domain} yet`, {
					description:
						"Check the record name and value. DNS changes can take a few minutes.",
				});
			}
		} catch (error) {
			toast.error((error as Error).message);
		} finally {
			setChecking(null);
		}
	}

	async function handleRemove(row: OrgDomain) {
		const ok = await confirm({
			title: `Remove ${row.domain}?`,
			description:
				"Publisher pages on this domain lose the Verified badge it gave them. You can add it again later with a new record.",
			actionLabel: "Remove domain",
			destructive: true,
		});
		if (!ok) {
			return;
		}
		try {
			await removeDomain(orgId, row._id);
			setDomains((list) => (list ?? []).filter((d) => d._id !== row._id));
		} catch (error) {
			toast.error((error as Error).message);
		}
	}

	return (
		<section className="space-y-4 pt-4" data-testid="domains-tab">
			<div className={PANEL}>
				<h2 className={SECTION_TITLE}>Verified domains</h2>
				<p className="mt-1 text-[14px] text-foreground/60 leading-relaxed">
					Prove your team runs a domain. Your publisher page and its tools show
					Verified, with the domain next to it.
				</p>
				{canManage ? (
					<form
						className="mt-4 flex flex-col gap-2 sm:flex-row"
						onSubmit={handleAdd}
					>
						<label className="sr-only" htmlFor="org-domain-input">
							Domain
						</label>
						<Input
							autoCapitalize="none"
							autoComplete="off"
							className={`${PANEL_FIELD} rounded-full sm:flex-1`}
							id="org-domain-input"
							inputMode="url"
							onChange={(e) => setDraft(e.target.value)}
							placeholder="acme.com"
							spellCheck={false}
							value={draft}
						/>
						<button
							className={`${PANEL_ACTION_SOLID} h-10`}
							disabled={adding || !draft.trim()}
							type="submit"
						>
							{adding ? "Adding" : "Add domain"}
						</button>
					</form>
				) : (
					<p className="mt-3 text-[13.5px] text-foreground/60">
						Owners and admins can add domains. You can check them.
					</p>
				)}
			</div>

			{domains === null && !loadError && (
				<div className="rounded-2xl bg-frame p-4 sm:p-5">
					<ContentSkeleton label="Loading your domains">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<div className="flex items-center gap-2">
								<p className="font-medium text-[16px]">example.com</p>
								<div className="h-6 w-20 rounded-full bg-background" />
							</div>
							<div className="flex gap-2">
								<div className="h-9 w-28 rounded-full bg-background" />
								<div className="h-9 w-20 rounded-full bg-background" />
							</div>
						</div>
						<p className="mt-2 text-[13.5px] leading-relaxed">
							How the domain was proved and when it was last checked.
						</p>
						<p className="mt-4 text-[13.5px]">The setup steps</p>
					</ContentSkeleton>
				</div>
			)}
			{loadError && (
				<div className={PANEL}>
					<p className="text-[14px] text-foreground/70">
						Your domains could not load.
					</p>
					<button
						className={`${PANEL_ACTION_SOLID} mt-3`}
						onClick={load}
						type="button"
					>
						Try again
					</button>
				</div>
			)}
			{domains && domains.length > 0 && (
				<ul className="space-y-3">
					{domains.map((row) => (
						<DomainCard
							canManage={canManage}
							checking={checking === row._id}
							domain={row}
							key={row._id}
							onCheck={() => handleCheck(row)}
							onRemove={() => handleRemove(row)}
						/>
					))}
				</ul>
			)}
			{dialog}
		</section>
	);
}
