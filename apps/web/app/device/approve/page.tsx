import { Suspense } from "react";
import { ApproveContent } from "./approve-content";
import { ApproveSkeleton } from "./approve-skeleton";

export default function DeviceApprovePage() {
	return (
		<Suspense fallback={<ApproveSkeleton />}>
			<ApproveContent />
		</Suspense>
	);
}
