"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Label } from "@updatenight/ui/components/label";
import { useId, useMemo, useState } from "react";
import { encode } from "uqr";
import { useCopy } from "@/src/components/share/copy-link";
import { type AppSetup, finishApp } from "@/src/lib/two-step/api";
import { twoStepErrorText } from "@/src/lib/two-step/passkey-browser";
import { qrPath, setupKey } from "@/src/lib/two-step/setup";
import { APP_CODE_LENGTH, AppCodeInput } from "./app-code-input";

/** The empty edge a QR code needs to be read, in squares. */
const QR_BORDER = 4;
const SPACES = / /g;

function QrCode({ text }: { text: string }) {
	const { path, size } = useMemo(() => {
		const code = encode(text, { border: QR_BORDER, ecc: "M" });
		return { path: qrPath(code.data), size: code.size };
	}, [text]);
	return (
		<svg
			// Dark on white in both themes: some apps cannot read it inverted.
			className="mx-auto size-48 rounded-2xl bg-white text-black"
			role="img"
			shapeRendering="crispEdges"
			viewBox={`0 0 ${size} ${size}`}
		>
			<title>QR code for your authenticator app</title>
			<path d={path} fill="currentColor" />
		</svg>
	);
}

function AppSetupBody({
	onDone,
	setup,
}: {
	onDone: () => Promise<void>;
	setup: AppSetup;
}) {
	const id = useId();
	const key = setupKey(setup.totpURI);
	const { copied, copy } = useCopy(key.replace(SPACES, ""));
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function finish(typed: string) {
		if (busy) {
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await finishApp(typed);
			await onDone();
		} catch (failure) {
			setError(twoStepErrorText(failure));
			setCode("");
		} finally {
			setBusy(false);
		}
	}

	return (
		<form
			className="space-y-5"
			onSubmit={(event) => {
				event.preventDefault();
				if (code.length === APP_CODE_LENGTH) {
					finish(code);
				}
			}}
		>
			<a
				className={buttonVariants({
					className: "w-full sm:hidden",
					size: "lg",
					variant: "outline",
				})}
				href={setup.totpURI}
			>
				Open in your authenticator app
			</a>
			<QrCode text={setup.totpURI} />
			<div className="space-y-1.5 text-center">
				<p className="text-[13px] text-muted-foreground">
					Or type this key into the app
				</p>
				<p className="select-all break-words font-mono text-[14px] text-foreground">
					{key}
				</p>
				<Button onClick={copy} size="sm" variant="ghost">
					{copied ? "Copied" : "Copy key"}
				</Button>
			</div>
			<div className="space-y-2">
				<Label htmlFor={id}>Then type the code the app shows</Label>
				<AppCodeInput
					id={id}
					invalid={error !== null}
					onChange={setCode}
					onComplete={finish}
					value={code}
				/>
				{error && (
					<p className="text-destructive text-sm" role="alert">
						{error}
					</p>
				)}
			</div>
			<Button
				className="w-full"
				disabled={busy || code.length < APP_CODE_LENGTH}
				size="lg"
				type="submit"
			>
				{busy ? "Checking…" : "Turn it on"}
			</Button>
		</form>
	);
}

/** Adds the account to an authenticator app; it counts after its first code. */
export function AppSetupDialog({
	onClose,
	onDone,
	setup,
}: {
	onClose: () => void;
	/** Runs after the first right code. */
	onDone: () => Promise<void>;
	/** The secret of the new app, or null while the dialog is closed. */
	setup: AppSetup | null;
}) {
	return (
		<Credenza
			onOpenChange={(open) => {
				if (!open) {
					onClose();
				}
			}}
			open={setup !== null}
		>
			<CredenzaContent className="sm:max-h-[calc(100dvh-2rem)] sm:overflow-y-auto">
				<CredenzaHeader>
					<CredenzaTitle>Set up your authenticator app</CredenzaTitle>
					<CredenzaDescription>
						Scan the code with an app such as Google Authenticator, 1Password or
						Apple Passwords.
					</CredenzaDescription>
				</CredenzaHeader>
				{setup && <AppSetupBody onDone={onDone} setup={setup} />}
			</CredenzaContent>
		</Credenza>
	);
}
