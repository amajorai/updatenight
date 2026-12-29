"use client";

import type { TwoStepStatus } from "@updatenight/config/two-step";
import { KeyRound } from "@updatenight/icons/lucide";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { Fingerprint, LifeBuoy, Smartphone } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
} from "@/src/components/gallery/gallery-classes";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import { MethodRowsSample } from "@/src/components/skeletons/samples";
import { useOnline } from "@/src/lib/offline/use-online";
import {
	type AppSetup,
	fetchTwoStepStatus,
	listPasskeys,
	needsNewSignIn,
	newRecoveryCodes,
	type PasskeyRow,
	removeApp,
	removePasskey,
	startApp,
} from "@/src/lib/two-step/api";
import { confirmed } from "@/src/lib/two-step/confirm";
import {
	addPasskey,
	twoStepErrorText,
} from "@/src/lib/two-step/passkey-browser";
import { AppSetupDialog } from "./app-setup-dialog";
import { type MethodChange, MethodDialog } from "./method-dialog";
import { RecoveryCodes } from "./recovery-codes";
import { SignInAgainButton } from "./sign-in-again-button";
import { twoStepHref } from "./two-step-paths";
import { usePasskeysSupported } from "./use-passkeys-supported";

const ICON = "size-[18px]";

const LAST_METHOD =
	" It is your only second step: the admin pages stay closed until you set up a new one.";

function MethodRow({
	action,
	icon,
	id,
	name,
	state,
}: {
	action: ReactNode;
	icon: ReactNode;
	id: string;
	name: string;
	state: ReactNode;
}) {
	return (
		<li className="flex items-center gap-3" data-method={id}>
			<span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background text-foreground">
				{icon}
			</span>
			<div className="min-w-0 flex-1">
				<p className="truncate font-medium text-[14px] text-foreground">
					{name}
				</p>
				<p className="text-[13px] text-muted-foreground">{state}</p>
			</div>
			{action}
		</li>
	);
}

function codesState(left: number): string {
	if (left === 0) {
		return "None left";
	}
	return left === 1 ? "1 left" : `${left} left`;
}

function passkeysState(count: number, supported: boolean): string {
	if (!supported) {
		return "This browser has no passkeys";
	}
	return count > 0
		? "Add one for each of your devices"
		: "Fingerprint, face, PIN or a security key";
}

/** Leads to a new sign-in, which comes back to the set-up page. */
function OldSignIn({ next }: { next?: string }) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<p className="min-w-0 flex-1 basis-56 text-[14px] text-foreground">
				Your sign-in is too old to add a method. Sign in again first.
			</p>
			<SignInAgainButton
				className={PANEL_ACTION_SOLID}
				returnPath={twoStepHref(next)}
			/>
		</div>
	);
}

function AppRow({
	busy,
	disabled,
	on,
	onClick,
}: {
	busy: boolean;
	disabled: boolean;
	on: boolean;
	onClick: () => void;
}) {
	return (
		<MethodRow
			action={
				<button
					aria-label={
						on ? "Remove the authenticator app" : "Set up an authenticator app"
					}
					className={PANEL_ACTION}
					disabled={disabled}
					onClick={onClick}
					type="button"
				>
					{busy && "Working…"}
					{!busy && (on ? "Remove" : "Set up")}
				</button>
			}
			icon={<Smartphone aria-hidden="true" className={ICON} />}
			id="app"
			name="Authenticator app"
			state={on ? "On" : "A code from an app on your phone"}
		/>
	);
}

function PasskeyItem({
	disabled,
	onRemove,
	row,
}: {
	disabled: boolean;
	onRemove: () => void;
	row: PasskeyRow;
}) {
	return (
		<MethodRow
			action={
				<button
					aria-label={`Remove the passkey ${row.name || ""}`.trim()}
					className={PANEL_ACTION}
					disabled={disabled}
					onClick={onRemove}
					type="button"
				>
					Remove
				</button>
			}
			icon={<KeyRound aria-hidden="true" className={ICON} />}
			id="passkey"
			name={row.name || "Passkey"}
			state={
				row.createdAt ? (
					<>
						Passkey, added <LocalTime format="date" value={row.createdAt} />
					</>
				) : (
					"Passkey"
				)
			}
		/>
	);
}

/** A full load, so the server reads the new second step afresh. */
function goOn(next: string) {
	window.location.assign(next);
}

/** The methods of the account, read again after every change. */
function useMethods(initial: TwoStepStatus | null) {
	const [status, setStatus] = useState(initial);
	const [passkeys, setPasskeys] = useState<PasskeyRow[] | null>(null);
	const [failed, setFailed] = useState(false);

	const load = useCallback(async () => {
		setFailed(false);
		try {
			const [standing, rows] = await Promise.all([
				fetchTwoStepStatus(),
				listPasskeys(),
			]);
			setStatus(standing);
			setPasskeys(rows);
			return standing;
		} catch {
			setFailed(true);
			return null;
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	return { failed, load, passkeys, status };
}

/**
 * The second steps of the account: an authenticator app, passkeys and the
 * recovery codes, each to add, change or remove. Used by the account page and
 * the set-up page, where `next` is the page to go on to. The page needs a
 * TwoStepHost for the questions of the API.
 */
export function TwoStepMethods({
	initial,
	next,
}: {
	initial: TwoStepStatus | null;
	next?: string;
}) {
	const online = useOnline();
	const passkeysWork = usePasskeysSupported();
	const { failed, load, passkeys, status } = useMethods(initial);
	const [busy, setBusy] = useState<"app" | "passkey" | null>(null);
	const [change, setChange] = useState<MethodChange | null>(null);
	const [setup, setSetup] = useState<AppSetup | null>(null);
	const [codes, setCodes] = useState<string[] | null>(null);
	const [oldSignIn, setOldSignIn] = useState(false);

	// Shown once only, so they stay up when the list cannot be read again.
	const newCodes = codes && (
		<RecoveryCodes
			codes={codes}
			onSaved={() => (next ? goOn(next) : setCodes(null))}
		/>
	);

	if (failed) {
		return (
			<div className="space-y-5">
				{newCodes}
				<div className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
					<p className="text-muted-foreground">
						Your two-step sign-in could not be loaded.
					</p>
					<button className={PANEL_ACTION} onClick={load} type="button">
						Try again
					</button>
				</div>
			</div>
		);
	}
	if (!(status && passkeys)) {
		return (
			<ContentSkeleton label="Loading your two-step sign-in">
				<MethodRowsSample rows={2} />
			</ContentSkeleton>
		);
	}

	const { app, needsPassword, recoveryCodesLeft, staff } = status;
	const steps = (app ? 1 : 0) + passkeys.length;
	const mustSignIn = oldSignIn || (steps === 0 && !status.freshSignIn);
	const off = !online || busy !== null;
	const lastMethod = staff && steps === 1 ? LAST_METHOD : "";

	/** Runs a call that adds a method, and notices a sign-in too old for it. */
	async function adding<T>(call: () => Promise<T>): Promise<T> {
		try {
			return await confirmed(call);
		} catch (error) {
			if (needsNewSignIn(error)) {
				setOldSignIn(true);
			}
			throw error;
		}
	}

	async function run(
		method: "app" | "passkey",
		failure: string,
		job: () => Promise<void>
	) {
		setBusy(method);
		try {
			await job();
		} catch (error) {
			toast.error(failure, { description: twoStepErrorText(error) });
		} finally {
			setBusy(null);
		}
	}

	async function beginApp(password?: string) {
		setSetup(await adding(() => startApp(password)));
	}

	function setUpApp() {
		if (!needsPassword) {
			return run("app", "The authenticator app was not set up", beginApp);
		}
		setChange({
			actionLabel: "Continue",
			description: "Type the password of your account to add an app.",
			run: beginApp,
			title: "Set up an authenticator app",
			withPassword: true,
		});
	}

	function askToRemoveApp() {
		setChange({
			actionLabel: "Remove",
			description: `The codes of your app stop working here, and so do your recovery codes.${lastMethod}`,
			destructive: true,
			run: async (password) => {
				await confirmed(() => removeApp(password));
				setCodes(null);
				toast.success("Authenticator app removed");
				await load();
			},
			title: "Remove your authenticator app?",
			withPassword: needsPassword,
		});
	}

	function makePasskey() {
		return run("passkey", "The passkey was not added", async () => {
			await adding(addPasskey);
			toast.success("Passkey added");
			const standing = await load();
			// An app comes with recovery codes; a first passkey gets them here.
			if (standing && !standing.app && standing.recoveryCodesLeft === 0) {
				setCodes(await confirmed(() => newRecoveryCodes()));
				await load();
			}
		});
	}

	function askToRemovePasskey({ id, name }: PasskeyRow) {
		setChange({
			actionLabel: "Remove",
			description: `"${name || "Passkey"}" no longer opens your account. Delete it on your device too.${lastMethod}`,
			destructive: true,
			run: async () => {
				await confirmed(() => removePasskey(id));
				toast.success("Passkey removed");
				await load();
			},
			title: "Remove this passkey?",
			withPassword: false,
		});
	}

	function askForCodes() {
		setChange({
			actionLabel: "Make new codes",
			description: "The recovery codes you have now stop working.",
			run: async (password) => {
				setCodes(await confirmed(() => newRecoveryCodes(password)));
				await load();
			},
			title: "Make new recovery codes?",
			withPassword: app && needsPassword,
		});
	}

	return (
		<div className="space-y-5" data-testid="two-step-methods">
			{mustSignIn && <OldSignIn next={next} />}
			{newCodes}
			<ul className="space-y-4">
				<AppRow
					busy={busy === "app"}
					disabled={off || (!app && mustSignIn)}
					on={app}
					onClick={app ? askToRemoveApp : setUpApp}
				/>
				{passkeys.map((row) => (
					<PasskeyItem
						disabled={off}
						key={row.id}
						onRemove={() => askToRemovePasskey(row)}
						row={row}
					/>
				))}
				<MethodRow
					action={
						<button
							aria-label="Add a passkey"
							className={PANEL_ACTION}
							disabled={off || mustSignIn || !passkeysWork}
							onClick={makePasskey}
							type="button"
						>
							{busy === "passkey" ? "Working…" : "Add"}
						</button>
					}
					icon={<Fingerprint aria-hidden="true" className={ICON} />}
					id="new-passkey"
					name={passkeys.length > 0 ? "Another passkey" : "Passkey"}
					state={passkeysState(passkeys.length, passkeysWork)}
				/>
				{steps > 0 && (
					<MethodRow
						action={
							<button
								aria-label="Make new recovery codes"
								className={PANEL_ACTION}
								disabled={off}
								onClick={askForCodes}
								type="button"
							>
								New codes
							</button>
						}
						icon={<LifeBuoy aria-hidden="true" className={ICON} />}
						id="recovery"
						name="Recovery codes"
						state={codesState(recoveryCodesLeft)}
					/>
				)}
			</ul>
			{next && steps > 0 && !codes && (
				<button
					className={PANEL_ACTION_SOLID}
					onClick={() => goOn(next)}
					type="button"
				>
					Continue
				</button>
			)}
			<MethodDialog change={change} onClose={() => setChange(null)} />
			<AppSetupDialog
				onClose={() => setSetup(null)}
				onDone={async () => {
					setCodes(setup?.backupCodes ?? null);
					setSetup(null);
					toast.success("Authenticator app set up");
					await load();
				}}
				setup={setup}
			/>
		</div>
	);
}
