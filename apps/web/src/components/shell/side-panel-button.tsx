"use client";

import { Credenza, CredenzaContent } from "@updatenight/ui/components/credenza";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { PanelRight } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

/**
 * Closes the drawer once a link of the panel has changed only what comes
 * after the "?" of the page, such as the one that opens the form to host.
 * Drawn in the open drawer alone, so no page waits for its address.
 */
function CloseOnQuery({ close }: { close: () => void }) {
	const query = useSearchParams().toString();
	const opened = useRef(query);
	useEffect(() => {
		if (query !== opened.current) {
			close();
		}
	}, [close, query]);
	return null;
}

/**
 * The right panel of a page on phones, where there is no room beside the
 * page: a round button at the top right that opens the same cards in the
 * bottom drawer. The page layouts that draw a right panel (NetworkLayout,
 * EntryPage, the component page) put it first in the page and hand it the
 * panel's cards; without cards there is no button.
 *
 * The cards are mounted only while the drawer is open, and it opens on phones
 * only, so a wider screen never holds them twice. Back closes the drawer
 * (Credenza gives it its own Back step).
 */
export function SidePanelButton({ children }: { children?: ReactNode }) {
	const phone = useIsPhone();
	const pathname = usePathname();
	const [open, setOpen] = useState(false);
	const close = useCallback(() => setOpen(false), []);

	// A link of the panel closes it once it has gone to its page.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes, whatever it is
	useEffect(() => {
		setOpen(false);
	}, [pathname]);

	if (!children) {
		return null;
	}
	return (
		<>
			{/* Partly in the room above the page (PAGE_TOP). In the sheet an entry
			    opens in, it stands beside the sheet's Close button. */}
			<div className="-mt-5 in-[[role=dialog]]:mr-11 mb-2 flex justify-end sm:hidden">
				<button
					aria-expanded={open}
					aria-haspopup="dialog"
					aria-label="Open side panel"
					className="flex size-10 items-center justify-center rounded-full bg-frame text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring"
					onClick={() => setOpen(true)}
					type="button"
				>
					<PanelRight aria-hidden="true" className="size-[18px]" />
				</button>
			</div>
			<Credenza onOpenChange={setOpen} open={phone && open}>
				<CredenzaContent aria-label="Side panel" className="px-3">
					<CloseOnQuery close={close} />
					{/* In the dark the drawer is as light as the cards' own fill, so
					    the cards take the next step up. */}
					<div className="min-w-0 space-y-4 dark:[--frame:var(--frame-hover)]">
						{children}
					</div>
				</CredenzaContent>
			</Credenza>
		</>
	);
}
