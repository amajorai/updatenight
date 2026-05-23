import { Suspense } from "react";
import { DeviceContent } from "./device-content";

export default function DevicePage() {
	return (
		<Suspense>
			<DeviceContent />
		</Suspense>
	);
}
