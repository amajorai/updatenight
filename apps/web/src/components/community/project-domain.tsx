"use client";

import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import Loader from "@updatenight/ui/components/loader";
import { VerifiedBadge } from "@updatenight/ui/components/verified-badge";
import { BadgeCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
	PANEL,
	PANEL_ACTION_SOLID,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { DomainCard } from "@/src/components/org-domains/domain-card";
import {
	checkProjectDomain,
	type ProjectDomainState,
	readProjectDomain,
	removeProjectDomain,
	startProjectDomain,
} from "./project-domain-api";

/** Marks a history entry whose sheet was opened on this page. */
const OPENED_HERE = "projectDomainOpenedHere";
const SHEET = "domain";

/** The current address with the sheet open or closed. */
function addressWith(open: boolean): string {
	const url = new URL(window.location.href);
	if (open) {
		url.searchParams.set("sheet", SHEET);
	} else {
		url.searchParams.delete("sheet");
	}
	return `${url.pathname}${url.search}${url.hash}`;
}

function openSheet() {
	window.history.pushState({ [OPENED_HERE]: true }, "", addressWith(true));
}

function closeSheet() {
	// Opened here: going back closes it, so Forward opens it again.
	if (window.history.state?.[OPENED_HERE]) {
		window.history.back();
		return;
	}
	window.history.replaceState(null, "", addressWith(false));
}

/** What the owner can do before there is a proof of their own. */
function BeforeProof({
	busy,
	onStart,
	state,
}: {
	busy: boolean;
	onStart: () => void;
	state: ProjectDomainState;
}) {
	if (state.verified) {
		return (
			<div className={PANEL}>
				<VerifiedBadge domain={state.verified.domain} />
				<p className="mt-3 text-[14px] text-foreground/70 leading-relaxed">
					This project is already verified: you or a team you are in proved{" "}
					{state.verified.domain}. There is nothing left to do here.
				</p>
			</div>
		);
	}
	if (!(state.domain && state.provable)) {
		return (
			<div className={PANEL}>
				<p className="text-[14px] text-foreground/70 leading-relaxed">
					{state.domain
						? `Many people share ${state.domain}, so nobody can prove that a page on it is theirs. A project can be verified when its website has its own domain or subdomain.`
						: "This project has no website, so there is no domain to verify."}
				</p>
			</div>
		);
	}
	return (
		<div className={PANEL}>
			<p className="break-words font-medium text-[16px]">{state.domain}</p>
			<p className="mt-2 text-[14px] text-foreground/70 leading-relaxed">
				Get a short code that only you can put on {state.domain}. When we find
				it there, your project shows Verified on its page and in lists.
			</p>
			<button
				className={`${PANEL_ACTION_SOLID} mt-4`}
				disabled={busy}
				onClick={onStart}
				type="button"
			>
				{busy ? "Getting your code" : "Get my code"}
			</button>
		</div>
	);
}

function ProjectDomainPanel({ projectId }: { projectId: string }) {
	const router = useRouter();
	const [state, setState] = useState<ProjectDomainState | null>(null);
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);
	const { confirm, dialog } = useConfirm();

	const load = useCallback(() => {
		setFailed(false);
		readProjectDomain(projectId)
			.then(setState)
			.catch(() => setFailed(true));
	}, [projectId]);

	useEffect(load, [load]);

	/** Runs one change and shows its answer; the page's badge follows. */
	async function run<T extends ProjectDomainState>(work: () => Promise<T>) {
		setBusy(true);
		try {
			const next = await work();
			setState(next);
			router.refresh();
			return next;
		} catch (error) {
			toast.error((error as Error).message);
			return null;
		} finally {
			setBusy(false);
		}
	}

	async function check() {
		const next = await run(() => checkProjectDomain(projectId));
		if (next?.found) {
			toast.success(`${next.domain} is verified`);
		} else if (next) {
			toast.error(`No proof found on ${next.domain} yet`, {
				description: next.sharedHost
					? "Check that the new version of your site is live."
					: "Check the record name and value. DNS changes can take a few minutes.",
			});
		}
	}

	async function remove(domain: string) {
		const ok = await confirm({
			title: `Remove ${domain}?`,
			description:
				"All your projects on this domain lose the Verified badge it gave them. You can start again later with a new code.",
			actionLabel: "Remove domain",
			destructive: true,
		});
		if (ok) {
			await run(() => removeProjectDomain(projectId));
		}
	}

	if (failed) {
		return (
			<div className={PANEL}>
				<p className="text-[14px] text-foreground/70">
					Your domain could not load.
				</p>
				<button
					className={`${PANEL_ACTION_SOLID} mt-3`}
					onClick={load}
					type="button"
				>
					Try again
				</button>
			</div>
		);
	}
	if (!state) {
		return <Loader />;
	}
	const { record } = state;
	return (
		<>
			{record ? (
				<ul>
					<DomainCard
						canManage
						checking={busy}
						dns={!state.sharedHost}
						domain={record}
						onCheck={check}
						onRemove={() => remove(record.domain)}
					/>
				</ul>
			) : (
				<BeforeProof
					busy={busy}
					onStart={() => run(() => startProjectDomain(projectId))}
					state={state}
				/>
			)}
			{dialog}
		</>
	);
}

/**
 * The owner's button to prove the domain of their project's website, and the
 * sheet it opens. The sheet lives in the address (`?sheet=domain`), so Back
 * closes it and a reload keeps it. The drawer on phones therefore adds no
 * Back step of its own.
 */
export function ProjectDomain({
	projectId,
	verified,
}: {
	projectId: string;
	verified: boolean;
}) {
	const open = useSearchParams().get("sheet") === SHEET;
	return (
		<>
			<button
				className={SECONDARY_ACTION}
				data-testid="project-domain-open"
				onClick={openSheet}
				type="button"
			>
				<BadgeCheck aria-hidden="true" className="size-4" />
				{verified ? "Manage domain" : "Verify domain"}
			</button>
			<Credenza
				backStep={false}
				onOpenChange={(next) => {
					if (!next) {
						closeSheet();
					}
				}}
				open={open}
			>
				<CredenzaContent className="data-[side=right]:sm:max-w-lg" side="right">
					<CredenzaHeader>
						<CredenzaTitle>Verify your domain</CredenzaTitle>
						<CredenzaDescription>
							Show people that you run this project's website.
						</CredenzaDescription>
					</CredenzaHeader>
					<div className="sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:px-6 sm:pb-6">
						<ProjectDomainPanel projectId={projectId} />
					</div>
				</CredenzaContent>
			</Credenza>
		</>
	);
}
