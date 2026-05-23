import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import { useEffect, useState } from "react";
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
	const [processing, setProcessing] = useState(false);
	const session = authClient.useSession();

	useEffect(() => {
		if (!session.isPending && !session.data?.user) {
			window.location.href = `/login?redirect=${encodeURIComponent(`/device?user_code=${user_code}`)}`;
		}
	}, [session.isPending, session.data, user_code]);

	if (session.isPending || !session.data?.user) return null;

	async function handleApprove() {
		setProcessing(true);
		try {
			await authClient.device.approve({ userCode: user_code });
			navigate({ to: "/" });
		} finally {
			setProcessing(false);
		}
	}

	async function handleDeny() {
		setProcessing(true);
		try {
			await authClient.device.deny({ userCode: user_code });
			navigate({ to: "/" });
		} finally {
			setProcessing(false);
		}
	}

	return (
		<div className="flex h-full items-center justify-center">
			<div className="w-full max-w-md p-6">
				<div className="mb-6">
					<PageHeader title="Authorize Device" subtitle={`Signed in as ${session.data.user.email}`} />
				</div>
				<div className="mb-6">
					<p className="font-mono text-lg font-bold tracking-widest text-center">{user_code}</p>
				</div>
				<div className="flex gap-3">
					<Button
						type="button"
						onClick={handleDeny}
						disabled={processing}
						size="xl"
						variant="outline"
						className="flex-1"
					>
						Deny
					</Button>
					<Button
						type="button"
						onClick={handleApprove}
						disabled={processing}
						size="xl"
						className="flex-1"
					>
						{processing ? "Authorizing..." : "Approve"}
					</Button>
				</div>
			</div>
		</div>
	);
}
