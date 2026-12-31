"use client";

import { AdminPanel } from "@updatenight/ui/components/admin/admin-page";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	pollTregPairingAction,
	saveTregTokenAction,
	startTregEmailAction,
	startTregPairingAction,
	verifyTregEmailAction,
} from "./actions";

// The API may ask for a second step before it does these.
const guarded = guardActions({
	saveTregTokenAction,
	startTregEmailAction,
	startTregPairingAction,
	verifyTregEmailAction,
});

const WAYS = [
	{ id: "approve", label: "Approve on Treg" },
	{ id: "email", label: "Email code" },
	{ id: "token", label: "Paste a key" },
] as const;

type Way = (typeof WAYS)[number]["id"];

const POLL_MS = 3000;
const PAIRING_LIMIT_MS = 10 * 60 * 1000;

function FormError({ error }: { error: string | null }) {
	return error ? (
		<p className="text-destructive text-sm" role="alert">
			{error}
		</p>
	) : null;
}

/** Sign in by approving a code on Treg's site, the way the Treg CLI does. */
function ApproveOnTreg({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
	const [pairing, setPairing] = useState<{
		code: string;
		loginId: string;
		url: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const signedIn = useRef(onSignedIn);
	signedIn.current = onSignedIn;

	useEffect(() => {
		if (!pairing) {
			return;
		}
		const started = Date.now();
		let live = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const poll = async () => {
			const state = await pollTregPairingAction(pairing.loginId).catch(
				() => "failed" as const
			);
			if (!live) {
				return;
			}
			if (state === "approved") {
				setPairing(null);
				toast.success("Signed in to Treg.");
				await signedIn.current();
				return;
			}
			if (state === "pending" && Date.now() - started < PAIRING_LIMIT_MS) {
				timer = setTimeout(poll, POLL_MS);
				return;
			}
			setPairing(null);
			setError(
				state === "failed"
					? "The sign-in failed. Start again."
					: "The code expired. Start again."
			);
		};
		timer = setTimeout(poll, POLL_MS);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [pairing]);

	const start = async () => {
		setBusy(true);
		setError(null);
		try {
			const result = await guarded.startTregPairingAction();
			if (result.ok) {
				setPairing(result);
				window.open(result.url, "_blank", "noopener,noreferrer");
			} else {
				setError(result.error);
			}
		} finally {
			setBusy(false);
		}
	};

	if (!pairing) {
		return (
			<div className="flex flex-col gap-4">
				<p className="text-foreground/70 text-sm">
					Treg opens in a new tab and asks you to approve a short code.
				</p>
				<FormError error={error} />
				<div>
					<Button disabled={busy} onClick={start} size="sm">
						{busy ? "Starting" : "Sign in with Treg"}
					</Button>
				</div>
			</div>
		);
	}

	return (
		<div aria-live="polite" className="flex flex-col gap-4">
			<p className="text-foreground/70 text-sm">
				Approve this code on Treg. This page signs in by itself once you do.
			</p>
			<p className="font-medium font-mono text-[28px] text-foreground tracking-[0.2em]">
				{pairing.code}
			</p>
			<div className="flex flex-wrap gap-2">
				<a
					className={buttonVariants({ size: "sm" })}
					href={pairing.url}
					rel="noopener noreferrer"
					target="_blank"
				>
					Open Treg
				</a>
				<Button onClick={() => setPairing(null)} size="sm" variant="ghost">
					Cancel
				</Button>
			</div>
		</div>
	);
}

/** Sign in with a one-time code Treg mails to the admin. */
function EmailCode({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
	const [email, setEmail] = useState("");
	const [code, setCode] = useState("");
	const [sent, setSent] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			if (sent) {
				const result = await guarded.verifyTregEmailAction(email, code);
				if (result.ok) {
					toast.success("Signed in to Treg.");
					await onSignedIn();
				} else {
					setError(result.error ?? "That code did not work.");
				}
			} else {
				const result = await guarded.startTregEmailAction(email);
				if (result.ok) {
					setSent(true);
				} else {
					setError(result.error ?? "The code was not sent.");
				}
			}
		} finally {
			setBusy(false);
		}
	};

	return (
		<form className="flex flex-col gap-4" onSubmit={submit}>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor="treg-email">Treg email</Label>
					<Input
						autoComplete="email"
						disabled={sent}
						id="treg-email"
						maxLength={200}
						onChange={(event) => setEmail(event.target.value)}
						required
						type="email"
						value={email}
					/>
				</div>
				{sent && (
					<div className="flex min-w-0 flex-col gap-2">
						<Label htmlFor="treg-code">Code from the email</Label>
						<Input
							autoComplete="one-time-code"
							id="treg-code"
							inputMode="numeric"
							maxLength={32}
							onChange={(event) => setCode(event.target.value)}
							required
							value={code}
						/>
					</div>
				)}
			</div>
			<FormError error={error} />
			<div className="flex flex-wrap gap-2">
				<Button disabled={busy} size="sm" type="submit">
					{sent ? "Sign in" : "Send code"}
				</Button>
				{sent && (
					<Button
						disabled={busy}
						onClick={() => {
							setSent(false);
							setCode("");
							setError(null);
						}}
						size="sm"
						type="button"
						variant="ghost"
					>
						Use another email
					</Button>
				)}
			</div>
		</form>
	);
}

/** Save an API key made on Treg. */
function PasteKey({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
	const [token, setToken] = useState("");
	const [team, setTeam] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			const result = await guarded.saveTregTokenAction(token, team);
			if (result.ok) {
				setToken("");
				toast.success("Treg key saved.");
				await onSignedIn();
			} else {
				setError(result.error ?? "The key was not saved.");
			}
		} finally {
			setBusy(false);
		}
	};

	return (
		<form className="flex flex-col gap-4" onSubmit={submit}>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor="treg-token">API key</Label>
					<Input
						aria-describedby="treg-token-hint"
						autoComplete="off"
						id="treg-token"
						maxLength={500}
						minLength={6}
						onChange={(event) => setToken(event.target.value)}
						required
						spellCheck={false}
						type="password"
						value={token}
					/>
					<p className="text-foreground/60 text-xs" id="treg-token-hint">
						Saved encrypted. Only the last characters are shown again.
					</p>
				</div>
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor="treg-team-slug">Team (optional)</Label>
					<Input
						aria-describedby="treg-team-slug-hint"
						autoCapitalize="none"
						autoComplete="off"
						id="treg-team-slug"
						maxLength={120}
						onChange={(event) => setTeam(event.target.value)}
						spellCheck={false}
						value={team}
					/>
					<p className="text-foreground/60 text-xs" id="treg-team-slug-hint">
						The team's short name on Treg. Empty uses your first team.
					</p>
				</div>
			</div>
			<FormError error={error} />
			<div>
				<Button disabled={busy} size="sm" type="submit">
					{busy ? "Saving" : "Save key"}
				</Button>
			</div>
		</form>
	);
}

export function TregSignIn({
	onSignedIn,
}: {
	onSignedIn: () => Promise<void>;
}) {
	const [way, setWay] = useState<Way>("approve");

	return (
		<AdminPanel className="flex flex-col gap-5">
			<fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
				<legend className="sr-only">How to sign in</legend>
				{WAYS.map((item) => (
					<Button
						aria-pressed={way === item.id}
						key={item.id}
						onClick={() => setWay(item.id)}
						size="sm"
						variant={way === item.id ? "default" : "secondary"}
					>
						{item.label}
					</Button>
				))}
			</fieldset>
			{way === "approve" && <ApproveOnTreg onSignedIn={onSignedIn} />}
			{way === "email" && <EmailCode onSignedIn={onSignedIn} />}
			{way === "token" && <PasteKey onSignedIn={onSignedIn} />}
		</AdminPanel>
	);
}
