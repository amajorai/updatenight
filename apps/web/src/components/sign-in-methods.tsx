"use client";

import { GithubMark } from "@updatenight/icons/github";
import { GoogleMark } from "@updatenight/icons/google";
import { KeyRound } from "@updatenight/icons/lucide";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
	PANEL_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import { MethodRowsSample } from "@/src/components/skeletons/samples";
import {
	HIDDEN_CHECK_TIMEOUT_MS,
	useTurnstile,
} from "@/src/components/turnstile-widget";
import { loadSignInProviders } from "@/src/hooks/use-sign-in-provider";
import { authClient } from "@/src/lib/auth-client";
import {
	authRequestError,
	PROVIDER_NAMES,
	PROVIDER_PARAM,
} from "@/src/lib/auth-errors";
import { useOnline } from "@/src/lib/offline/use-online";
import { requestPasswordLink } from "@/src/lib/password-link";
import {
	PASSWORD_METHOD,
	type SignInMethodId,
	type SignInMethodRow,
	signInMethodRows,
} from "@/src/lib/sign-in-methods";

/** The page a provider sends the person back to, with or without an error. */
const ACCOUNT_PAGE = "/account";

const LOAD_FAILED = "Your sign-in methods could not be loaded.";

function MethodIcon({ id }: { id: SignInMethodId }) {
	if (id === "github") {
		return <GithubMark className="size-[18px]" />;
	}
	if (id === "google") {
		return <GoogleMark className="size-[18px]" />;
	}
	return <KeyRound aria-hidden="true" className="size-[18px]" />;
}

function methodName(id: SignInMethodId): string {
	return id === PASSWORD_METHOD ? "Email and password" : PROVIDER_NAMES[id];
}

function methodState(row: SignInMethodRow): string {
	if (row.id === PASSWORD_METHOD) {
		return row.connected ? "Password set" : "No password yet";
	}
	return row.connected ? "Connected" : "Not connected";
}

/** The button words: `short` on phones, `full` from the sm breakpoint. */
function actionLabel(row: SignInMethodRow): { full: string; short: string } {
	if (row.id === PASSWORD_METHOD) {
		return row.connected
			? { full: "Change password", short: "Change" }
			: { full: "Set a password", short: "Set" };
	}
	const words = row.connected ? "Disconnect" : "Connect";
	return { full: words, short: words };
}

/** Why the button of a connected provider is off, if it is. */
function lockedReason(row: SignInMethodRow): string | undefined {
	if (row.id === PASSWORD_METHOD || !row.connected || row.canDisconnect) {
		return;
	}
	return "Your only way in. Add another first.";
}

/** One sign-in of the account, as GET /list-accounts returns it. */
interface LinkedAccount {
	/** better-auth's own id of the sign-in, which /unlink-account takes. */
	id: string;
	providerId: string;
}

/**
 * Removes every sign-in of `provider` from the account. Returns the first
 * error, or null when all are gone.
 */
async function unlinkProvider(
	accounts: readonly LinkedAccount[],
	provider: SignInMethodId
): Promise<{ code?: string; message?: string } | null> {
	const answers = await Promise.all(
		accounts
			.filter((account) => account.providerId === provider)
			.map((account) =>
				authClient
					.unlinkAccount({ accountId: account.id })
					.catch(() => ({ error: { message: "Try again in a moment." } }))
			)
	);
	return answers.find((answer) => answer.error)?.error ?? null;
}

/**
 * "Sign-in methods" on the Account page. One address is one account: the
 * password and every connected GitHub or Google sign-in open the same
 * account (packages/auth/src/account-linking.ts).
 *
 * - Password: "Set a password" or "Change password" mails a link to the
 *   account's address; whoever opens it chooses the password.
 * - GitHub, Google: Connect signs in at the provider and joins it to this
 *   account. The provider must have verified the same address. Disconnect
 *   removes it, unless it is the last way in.
 */
export function SignInMethods({ email }: { email: string }) {
	const online = useOnline();
	const [accounts, setAccounts] = useState<LinkedAccount[] | null>(null);
	const [registered, setRegistered] = useState<
		Awaited<ReturnType<typeof loadSignInProviders>>
	>([]);
	const [loadError, setLoadError] = useState(false);
	const [busy, setBusy] = useState<SignInMethodId | null>(null);
	// "Set a password" and "Change password" go through the same Turnstile
	// check as "Forgot password". It loads when the button is pressed and is
	// hidden unless Cloudflare needs a click; nothing without a site key.
	const captcha = useTurnstile({ appearance: "interaction-only" });

	const load = useCallback(async () => {
		setLoadError(false);
		const [answer, providers] = await Promise.all([
			authClient.listAccounts().catch(() => null),
			loadSignInProviders(),
		]);
		setRegistered(providers);
		if (!answer || answer.error || !Array.isArray(answer.data)) {
			setLoadError(true);
			return;
		}
		setAccounts(answer.data.map(({ id, providerId }) => ({ id, providerId })));
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	async function sendPasswordLink() {
		setBusy(PASSWORD_METHOD);
		await captcha.finished(HIDDEN_CHECK_TIMEOUT_MS);
		const blocked = captcha.blocker();
		if (blocked) {
			setBusy(null);
			toast.error("The email was not sent", {
				action: { label: "Try again", onClick: () => sendPasswordLink() },
				description: blocked,
			});
			return;
		}
		const failure = await requestPasswordLink(email, captcha.token());
		// A token works once: the next link needs a new check.
		captcha.reset();
		setBusy(null);
		if (failure) {
			toast.error("The email was not sent", { description: failure });
			return;
		}
		toast.success("Check your email", {
			description: `We sent a link to ${email}. It works for one hour.`,
		});
	}

	async function connect(provider: Exclude<SignInMethodId, "credential">) {
		setBusy(provider);
		const origin = window.location.origin;
		const failed = (message: string) => {
			setBusy(null);
			toast.error(`${PROVIDER_NAMES[provider]} was not connected`, {
				description: message,
			});
		};
		try {
			const { error } = await authClient.linkSocial({
				callbackURL: `${origin}${ACCOUNT_PAGE}`,
				// On failure the page says why (auth-error-notice.tsx).
				errorCallbackURL: `${origin}${ACCOUNT_PAGE}?${PROVIDER_PARAM}=${provider}`,
				provider,
			});
			if (error) {
				failed(authRequestError(error, "Try again in a moment."));
			}
		} catch {
			failed("Try again in a moment.");
		}
	}

	async function disconnect(provider: Exclude<SignInMethodId, "credential">) {
		setBusy(provider);
		const error = await unlinkProvider(accounts ?? [], provider);
		setBusy(null);
		if (error) {
			toast.error(`${PROVIDER_NAMES[provider]} was not disconnected`, {
				description: authRequestError(error, "Try again in a moment."),
			});
			return;
		}
		toast.success(`${PROVIDER_NAMES[provider]} disconnected`);
		await load();
	}

	function onAction(row: SignInMethodRow) {
		if (row.id === PASSWORD_METHOD) {
			return sendPasswordLink();
		}
		return row.connected ? disconnect(row.id) : connect(row.id);
	}

	const rows = accounts
		? signInMethodRows(
				accounts.map((account) => account.providerId),
				registered
			)
		: [];

	return (
		<section
			aria-labelledby="sign-in-methods-title"
			data-testid="sign-in-methods"
		>
			<h2 className={`${SECTION_TITLE} mb-1`} id="sign-in-methods-title">
				Sign-in methods
			</h2>
			<p className="mb-5 text-[14px] text-muted-foreground">
				Every method opens this same account. GitHub and Google connect when
				they use {email}.
			</p>
			{loadError && (
				<div className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
					<p className="text-muted-foreground">{LOAD_FAILED}</p>
					<button className={PANEL_ACTION} onClick={load} type="button">
						Try again
					</button>
				</div>
			)}
			{!(loadError || accounts) && (
				<ContentSkeleton label="Loading your sign-in methods">
					<MethodRowsSample rows={3} />
				</ContentSkeleton>
			)}
			{/* Rows are set apart by room alone: no rules between them. */}
			<ul className="space-y-4">
				{rows.map((row) => {
					const reason = lockedReason(row);
					const label = actionLabel(row);
					const working = busy === row.id;
					return (
						<li
							className="flex items-center gap-3"
							data-method={row.id}
							key={row.id}
						>
							<span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background text-foreground">
								<MethodIcon id={row.id} />
							</span>
							<div className="min-w-0 flex-1">
								<p className="font-medium text-[14px] text-foreground">
									{methodName(row.id)}
								</p>
								<p className="text-[13px] text-muted-foreground">
									{reason ?? methodState(row)}
								</p>
							</div>
							<button
								aria-label={working ? undefined : label.full}
								className={PANEL_ACTION}
								disabled={!online || busy !== null || reason !== undefined}
								onClick={() => onAction(row)}
								type="button"
							>
								{working ? (
									"Working…"
								) : (
									<>
										<span className="sm:hidden">{label.short}</span>
										<span className="max-sm:hidden">{label.full}</span>
									</>
								)}
							</button>
						</li>
					);
				})}
			</ul>
			{captcha.widget}
		</section>
	);
}
