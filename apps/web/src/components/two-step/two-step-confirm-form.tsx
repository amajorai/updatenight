"use client";

import type { TwoStepMethod } from "@updatenight/config/two-step";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { useId, useState } from "react";
import type { ConfirmAnswer } from "@/src/lib/two-step/api";
import {
	answerPasskey,
	twoStepErrorText,
} from "@/src/lib/two-step/passkey-browser";
import { offeredMethods } from "@/src/lib/two-step/setup";
import { APP_CODE_LENGTH, AppCodeInput } from "./app-code-input";
import { usePasskeysSupported } from "./use-passkeys-supported";

/** Words of the link that changes to another way. */
const SWITCH_TO: Record<TwoStepMethod, string> = {
	app: "Use your authenticator app",
	passkey: "Use a passkey",
	recovery: "Use a recovery code",
};

/** The shortest recovery code the API takes. */
const MIN_RECOVERY_CODE = 6;
const MAX_RECOVERY_CODE = 40;

/**
 * Asks for one second step: a passkey, the code of an authenticator app or a
 * recovery code. `onAnswer` checks the answer and rejects a wrong one with
 * the words to show; what happens after a right one is up to the caller.
 */
export function TwoStepConfirmForm({
	methods,
	onAnswer,
}: {
	/** The ways this account has, the first one shown at once. */
	methods?: readonly TwoStepMethod[];
	onAnswer: (answer: ConfirmAnswer) => Promise<void>;
}) {
	const id = useId();
	const offered = offeredMethods(methods, usePasskeysSupported());
	const [picked, setPicked] = useState<TwoStepMethod | null>(null);
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const method =
		picked && offered.includes(picked) ? picked : (offered[0] ?? "recovery");
	const shortest = method === "app" ? APP_CODE_LENGTH : MIN_RECOVERY_CODE;

	async function send(answer: () => Promise<ConfirmAnswer>) {
		if (busy) {
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await onAnswer(await answer());
		} catch (failure) {
			setError(twoStepErrorText(failure));
			// A code of an app is short and changes: the next try types it again.
			if (method === "app") {
				setCode("");
			}
		} finally {
			setBusy(false);
		}
	}

	function sendCode(typed: string) {
		if (method !== "passkey") {
			send(async () => ({ code: typed.trim(), method }));
		}
	}

	function pick(next: TwoStepMethod) {
		setPicked(next);
		setCode("");
		setError(null);
	}

	return (
		<form
			className="space-y-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (method === "passkey") {
					send(async () => ({
						method: "passkey",
						response: await answerPasskey(),
					}));
				} else if (code.trim().length >= shortest) {
					sendCode(code);
				}
			}}
		>
			{method === "app" && (
				<div className="space-y-2">
					<Label htmlFor={id}>Code from your authenticator app</Label>
					<AppCodeInput
						id={id}
						invalid={error !== null}
						onChange={setCode}
						onComplete={sendCode}
						value={code}
					/>
				</div>
			)}
			{method === "recovery" && (
				<div className="space-y-2">
					<Label htmlFor={id}>Recovery code</Label>
					<Input
						aria-invalid={error !== null}
						autoCapitalize="none"
						autoComplete="off"
						autoCorrect="off"
						id={id}
						inputSize="lg"
						maxLength={MAX_RECOVERY_CODE}
						onChange={(event) => setCode(event.target.value)}
						spellCheck={false}
						value={code}
					/>
					<p className="text-[13px] text-muted-foreground">
						One of the codes you saved at set-up. Each works once.
					</p>
				</div>
			)}
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
			<Button
				className="w-full"
				disabled={
					busy || (method !== "passkey" && code.trim().length < shortest)
				}
				size="lg"
				type="submit"
			>
				{busy && "Checking…"}
				{!busy && (method === "passkey" ? "Use your passkey" : "Confirm")}
			</Button>
			<div className="flex flex-wrap gap-x-4 gap-y-2">
				{offered
					.filter((other) => other !== method)
					.map((other) => (
						<button
							className="text-muted-foreground text-sm underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
							disabled={busy}
							key={other}
							onClick={() => pick(other)}
							type="button"
						>
							{SWITCH_TO[other]}
						</button>
					))}
			</div>
		</form>
	);
}
