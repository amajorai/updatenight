"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { type FormEvent, useId, useRef, useState } from "react";
import { twoStepErrorText } from "@/src/lib/two-step/passkey-browser";

/** One change to the sign-in of the account, asked before it is made. */
export interface MethodChange {
	actionLabel: string;
	description: string;
	destructive?: boolean;
	/** Makes the change; a rejection is shown and keeps the dialog open. */
	run: (password?: string) => Promise<void>;
	title: string;
	/** The change needs the password of the account. */
	withPassword: boolean;
}

/** Asks before a change, with the password where the account has one. */
export function MethodDialog({
	change,
	onClose,
}: {
	change: MethodChange | null;
	onClose: () => void;
}) {
	const id = useId();
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// The words stay up while it closes, so it does not empty as it leaves.
	const last = useRef<MethodChange | null>(null);
	if (change) {
		last.current = change;
	}
	const shown = change ?? last.current;

	function close() {
		setPassword("");
		setError(null);
		onClose();
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!change || busy) {
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await change.run(change.withPassword ? password : undefined);
			close();
		} catch (failure) {
			setError(twoStepErrorText(failure));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Credenza
			onOpenChange={(open) => {
				if (!(open || busy)) {
					close();
				}
			}}
			open={change !== null}
		>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>{shown?.title}</CredenzaTitle>
					<CredenzaDescription>{shown?.description}</CredenzaDescription>
				</CredenzaHeader>
				<form className="space-y-2" id={`${id}-form`} onSubmit={submit}>
					{shown?.withPassword && (
						<>
							<Label htmlFor={id}>Your password</Label>
							<Input
								autoComplete="current-password"
								id={id}
								inputSize="lg"
								onChange={(event) => setPassword(event.target.value)}
								required
								type="password"
								value={password}
							/>
						</>
					)}
					{error && (
						<p className="text-destructive text-sm" role="alert">
							{error}
						</p>
					)}
				</form>
				<CredenzaFooter>
					<CredenzaClose disabled={busy} render={<Button variant="outline" />}>
						Cancel
					</CredenzaClose>
					<Button
						disabled={busy || (shown?.withPassword && password === "")}
						form={`${id}-form`}
						type="submit"
						variant={shown?.destructive ? "destructive" : "default"}
					>
						{busy ? "Working…" : shown?.actionLabel}
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}
