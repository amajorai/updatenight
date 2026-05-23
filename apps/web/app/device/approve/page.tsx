import { Suspense } from "react";
import { ApproveContent } from "./approve-content";

export default function DeviceApprovePage() {
	return (
		<Suspense>
			<ApproveContent />
		</Suspense>
	);
}
