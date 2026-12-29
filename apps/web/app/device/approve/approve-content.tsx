"use client";

import { DeviceApprovalView } from "@updatenight/ui/components/device-approval-view";
import { useDeviceApproval } from "@updatenight/ui/hooks/use-device-approval";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { BarePageHeader } from "@/src/components/bare-page-header";
import { authClient } from "@/src/lib/auth-client";
import { ApproveSkeleton } from "./approve-skeleton";

export function ApproveContent() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const userCode = searchParams.get("user_code") ?? "";
	const session = authClient.useSession();
	const approval = useDeviceApproval({
		client: authClient,
		onDone: () => router.push("/"),
		signedIn: Boolean(session.data?.user),
		userCode,
	});

	useEffect(() => {
		if (!(session.isPending || session.data?.user)) {
			window.location.href = `/login?redirect=${encodeURIComponent(`/device?user_code=${userCode}`)}`;
		}
	}, [session.isPending, session.data, userCode]);

	if (session.isPending || !session.data?.user) {
		return <ApproveSkeleton />;
	}

	return (
		<DeviceApprovalView
			actionError={approval.actionError}
			header={
				<BarePageHeader
					subtitle={`Signed in as ${session.data.user.email}`}
					title="Approve this device"
				/>
			}
			onApprove={() => approval.act("approve")}
			onDeny={() => approval.act("deny")}
			processing={approval.processing}
			request={approval.request}
			userCode={userCode}
		/>
	);
}
