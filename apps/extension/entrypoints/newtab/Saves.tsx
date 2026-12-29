import { useCallback, useEffect, useState } from "react";
import { LIBRARY_URL, type LibraryItem, listLibraryItems } from "@/lib/self-library";
import { useAuth } from "@/lib/use-auth";
import { LinkRows, libraryRow } from "../popup/views/LinkRows";
import { LoadError } from "../popup/views/LoadError";
import { failure, RowsSkeleton, Section } from "./parts";

const SAVES_COUNT = 5;
const LOADING = <RowsSkeleton count={SAVES_COUNT} label="Loading your saves" />;

/** The newest saves of the signed-in person. Never kept on the computer. */
function Library() {
	const [items, setItems] = useState<LibraryItem[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		setError(null);
		try {
			setItems(await listLibraryItems("", SAVES_COUNT));
		} catch {
			setError(failure("Your saves"));
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const failed = error !== null;
	useEffect(() => {
		if (!failed) return;
		const onOnline = () => void load();
		window.addEventListener("online", onOnline);
		return () => window.removeEventListener("online", onOnline);
	}, [failed, load]);

	if (error) return <LoadError message={error} onRetry={() => void load()} />;
	if (!items) return LOADING;
	if (items.length === 0) {
		return (
			<p className="nt-plain">No saves yet. Press the Update Night button in the toolbar on any page to save it.</p>
		);
	}
	return <LinkRows rows={items.map(libraryRow)} />;
}

function SignIn({ auth }: { auth: ReturnType<typeof useAuth> }) {
	const [starting, setStarting] = useState(false);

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
	return (
		<Section
			id="nt-saves"
			title="Your saves"
			link={auth.user ? { href: LIBRARY_URL, label: "Open library" } : undefined}
			busy={auth.loading}
		>
			{auth.loading ? LOADING : auth.user ? <Library key={auth.user.id} /> : <SignIn auth={auth} />}
		</Section>
	);
}
