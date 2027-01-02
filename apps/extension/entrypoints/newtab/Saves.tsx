import { useCallback, useEffect, useState } from "react";
import { within } from "@/lib/newtab-feed";
import { listSaves, type SavedRow } from "@/lib/saved-list";
import { LIBRARY_URL, LibraryApiError } from "@/lib/self-library";
import { useAuth } from "@/lib/use-auth";
import { LinkRows } from "../popup/views/LinkRows";
import { LoadError } from "../popup/views/LoadError";
import { failure, RowsSkeleton, Section } from "./parts";

const SAVES_COUNT = 5;
/** Only how many rows this part had last time, so what is below it stays in place. */
const ROWS_KEY = "un_newtab_saves";

function Loading() {
	const last = Number(localStorage.getItem(ROWS_KEY) ?? SAVES_COUNT);
	return <RowsSkeleton count={Math.min(Math.max(last, 1), SAVES_COUNT)} label="Loading your saves" />;
}

const signInEnded = (error: unknown) => error instanceof LibraryApiError && error.reason === "unauthorized";

/** The newest saves of the signed-in person. Never kept on the computer. */
function Library({ onSignedOut }: { onSignedOut: () => void }) {
	const [items, setItems] = useState<SavedRow[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		setError(null);
		try {
			setItems(await within(listSaves("", SAVES_COUNT)));
		} catch (reason) {
			if (signInEnded(reason)) onSignedOut();
			else setError(failure("Your saves"));
		}
	}, [onSignedOut]);

	useEffect(() => {
		void load();
	}, [load]);

	useEffect(() => {
		// Back on this tab: show what was saved in another one, and hide the saves
		// when the person signed out there.
		const onShown = () => {
			if (document.visibilityState !== "visible") return;
			within(listSaves("", SAVES_COUNT))
				.then((newest) => {
					setItems(newest);
					setError(null);
				})
				.catch((reason) => {
					if (signInEnded(reason)) onSignedOut();
				});
		};
		document.addEventListener("visibilitychange", onShown);
		return () => document.removeEventListener("visibilitychange", onShown);
	}, [onSignedOut]);

	const count = items?.length;
	useEffect(() => {
		if (count !== undefined) localStorage.setItem(ROWS_KEY, String(count));
	}, [count]);

	const failed = error !== null;
	useEffect(() => {
		if (!failed) return;
		const onOnline = () => void load();
		window.addEventListener("online", onOnline);
		return () => window.removeEventListener("online", onOnline);
	}, [failed, load]);

	if (error) return <LoadError message={error} onRetry={() => void load()} />;
	if (!items) return <Loading />;
	if (items.length === 0) {
		return (
			<p className="nt-plain">No saves yet. Press the Update Night button in the toolbar on any page to save it.</p>
		);
	}
	return <LinkRows rows={items} />;
}

function SignIn({ auth }: { auth: ReturnType<typeof useAuth> }) {
	const [starting, setStarting] = useState(false);
	useEffect(() => localStorage.setItem(ROWS_KEY, "0"), []);

	function start() {
		setStarting(true);
		auth
			.login()
			.catch(() => undefined) // The reason is in auth.error.
			.finally(() => setStarting(false));
	}

	return (
		<p className="nt-plain">
			<span role="status">
				{auth.waiting
					? "Approve the request in the tab that just opened."
					: (auth.error ?? "Sign in to see your saves here.")}
			</span>
			{auth.waiting ? (
				<button type="button" className="btn-secondary btn-small" onClick={() => void auth.cancel()}>
					Cancel
				</button>
			) : (
				<button type="button" className="btn-secondary btn-small" disabled={starting} onClick={start}>
					Sign in
				</button>
			)}
		</p>
	);
}

export function Saves() {
	const auth = useAuth();
	// Not a sign-out: words typed in the popup stay for when the person signs in again.
	const { signInAgain } = auth;
	const onSignedOut = useCallback(() => void signInAgain(), [signInAgain]);
	return (
		<Section
			id="nt-saves"
			title="Your saves"
			link={auth.user ? { href: LIBRARY_URL, label: "Open Saved" } : undefined}
			busy={auth.loading}
		>
			{auth.loading ? <Loading /> : auth.user ? <Library key={auth.user.id} onSignedOut={onSignedOut} /> : <SignIn auth={auth} />}
		</Section>
	);
}
