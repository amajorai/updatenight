import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { DeviceApprovalView } from "@updatenight/ui/components/device-approval-view";
import { useDeviceApproval } from "@updatenight/ui/hooks/use-device-approval";
import { useEffect } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/device/approve")({
	validateSearch: z.object({ user_code: z.string() }),
	component: DeviceApprovePage,
});

function DeviceApprovePage() {
	const navigate = useNavigate();
	const { user_code } = useSearch({ from: "/device/approve" });
	const session = authClient.useSession();
	const approval = useDeviceApproval({
		client: authClient,
		onDone: () => navigate({ to: "/" }),
		signedIn: Boolean(session.data?.user),
		userCode: user_code,
	});

	useEffect(() => {
		if (!session.isPending && !session.data?.user) {
			window.location.href = `/login?redirect=${encodeURIComponent(`/device?user_code=${user_code}`)}`;
		}
	}, [session.isPending, session.data, user_code]);

	if (session.isPending || !session.data?.user) return null;

	return (
		<DeviceApprovalView
			actionError={approval.actionError}
			header={<PageHeader title="Authorize Device" subtitle={`Signed in as ${session.data.user.email}`} />}
			onApprove={() => approval.act("approve")}
			onDeny={() => approval.act("deny")}
			processing={approval.processing}
			request={approval.request}
			userCode={user_code}
		/>
	);
}
