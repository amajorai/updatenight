"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/src/lib/auth-client";
import {
	claimReferralAction,
	referralOfferAction,
} from "@/src/lib/referral/actions";
import {
	INVITE_BANNER_CLOSED_KEY,
	inviteBannerVisible,
	parseBannerClosedAt,
} from "@/src/lib/referral/program";
import { InviteBanner } from "./invite-banner";

// One answer per tab about whether the discount is set up.
const OFFER_KEY = "un_invite_offer";

function readStored(storage: "local" | "session", key: string): string | null {
	try {
		return (storage === "local" ? localStorage : sessionStorage).getItem(key);
	} catch {
		// Storage can be blocked. The banner then just shows again.
		return null;
	}
}

function writeStored(
	storage: "local" | "session",
	key: string,
	value: string
): void {
	try {
		(storage === "local" ? localStorage : sessionStorage).setItem(key, value);
	} catch {
		// Storage can be blocked; nothing depends on it.
	}
}

/**
 * Rendered only for a browser that holds the referral cookie (the server
 * reads it; this component never sees its text).
 *
 * Signed in: the cookie is handed to the API once, which records who
 * referred a new account, and is then deleted. Signed out and invited by a
 * code: the invite banner, while the discount is set up.
 */
export function ReferralVisitor({ invited }: { invited: boolean }) {
	const { data: session, isPending } = authClient.useSession();
	const signedIn = Boolean(session?.user);
	const pathname = usePathname();
	const claimed = useRef(false);
	const [offer, setOffer] = useState(false);
	// undefined until the browser's storage was read.
	const [closedAt, setClosedAt] = useState<number | null | undefined>(
		undefined
	);

	useEffect(() => {
		if (isPending || !signedIn || claimed.current) {
			return;
		}
		claimed.current = true;
		claimReferralAction().catch(() => {
			// The cookie stays and the next visit tries again.
		});
	}, [isPending, signedIn]);

	useEffect(() => {
		if (isPending || signedIn || !invited) {
			return;
		}
		setClosedAt(
			parseBannerClosedAt(readStored("local", INVITE_BANNER_CLOSED_KEY))
		);
		const known = readStored("session", OFFER_KEY);
		if (known === "1" || known === "0") {
			setOffer(known === "1");
			return;
		}
		let cancelled = false;
		referralOfferAction()
			.then((live) => {
				if (cancelled) {
					return;
				}
				setOffer(live);
				writeStored("session", OFFER_KEY, live ? "1" : "0");
			})
			.catch(() => {
				// No answer: no banner.
			});
		return () => {
			cancelled = true;
		};
	}, [isPending, signedIn, invited]);

	if (
		isPending ||
		closedAt === undefined ||
		!inviteBannerVisible({
			closedAt,
			invited,
			now: Date.now(),
			offer,
			pathname,
			signedIn,
		})
	) {
		return null;
	}

	return (
		<InviteBanner
			onClose={() => {
				const now = Date.now();
				writeStored("local", INVITE_BANNER_CLOSED_KEY, String(now));
				setClosedAt(now);
			}}
		/>
	);
}
