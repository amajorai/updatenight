"use client";

import { Button } from "@updatenight/ui/components/button";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/src/components/page-header";
import { authClient } from "@/src/lib/auth-client";

export default function DeviceApprovePage() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const userCode = searchParams.get("user_code") ?? "";
	const [processing, setProcessing] = useState(false);
	const session = authClient.useSession();

	useEffect(() => {
		if (!(session.isPending || session.data?.user)) {
			window.location.href = `/login?redirect=${encodeURIComponent(`/device?user_code=${userCode}`)}`;
		}
	}, [session.isPending, session.data, userCode]);

	if (session.isPending || !session.data?.user) {
		return null;
	}

	async function handleAction(action: "approve" | "deny") {
		setProcessing(true);
		try {
			await authClient.device[action]({ userCode });
			router.push("/");
		} finally {
			setProcessing(false);
		}
	}

	return (
		<div className="flex h-full items-center justify-center">
			<div className="w-full max-w-md p-6">
				<div className="mb-6">
					<PageHeader
						subtitle={`Signed in as ${session.data.user.email}`}
						title="Authorize Device"
					/>
				</div>
				<div className="mb-6">
					<p className="text-center font-bold font-mono text-lg tracking-widest">
						{userCode}
					</p>
				</div>
				<div className="flex gap-3">
					<Button
						className="flex-1"
						disabled={processing}
						onClick={() => handleAction("deny")}
						size="xl"
						type="button"
						variant="outline"
					>
						Deny
					</Button>
					<Button
						className="flex-1"
						disabled={processing}
						onClick={() => handleAction("approve")}
						size="xl"
						type="button"
					>
						{processing ? "Authorizing..." : "Approve"}
					</Button>
				</div>
			</div>
		</div>
	);
}
