"use client";

import { CENTERED_PAGE_FRAME } from "@updatenight/ui/lib/site-nav";
import { BarePageHeader } from "@/src/components/bare-page-header";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";

/** The device approval page while the sign-in is checked. */
export function ApproveSkeleton() {
	return (
		<div className={CENTERED_PAGE_FRAME}>
			<div className="w-full max-w-md">
				<BarePageHeader title="Approve this device" />
				<ContentSkeleton className="mt-3" label="Checking your sign-in">
					<p className="mb-6 text-[15px] leading-relaxed">
						Signed in as your address
					</p>
					<p className="mb-6 text-center font-bold text-lg tracking-widest">
						ABCD1234
					</p>
					<div className="mb-6 space-y-1 text-center text-sm">
						<p>Requested by the app</p>
						<p>
							What the app may do. Approving signs this app in to your account.
						</p>
						<p>Only approve a sign-in you started yourself.</p>
					</div>
					<div className="flex gap-3">
						<div className="h-14 flex-1 rounded-full bg-frame" />
						<div className="h-14 flex-1 rounded-full bg-frame" />
					</div>
				</ContentSkeleton>
			</div>
		</div>
	);
}
