import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { useState } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/device/")({
	validateSearch: z.object({ user_code: z.string().optional() }),
	component: DevicePage,
});

function DevicePage() {
	const navigate = useNavigate();
	const { user_code: initialCode } = useSearch({ from: "/device/" });
	const [code, setCode] = useState(initialCode ?? "");
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const session = authClient.useSession();

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setError(null);

		const formatted = code.trim().replace(/-/g, "").toUpperCase();

		if (!session.data?.user) {
			navigate({
				to: "/login",
				search: { redirect: `/device?user_code=${encodeURIComponent(formatted)}` } as never,
			});
			return;
		}

		setLoading(true);
		try {
			const resp = await (authClient as any).device({ query: { user_code: formatted } });
			if (resp?.error) {
				setError(resp.error.message ?? "Invalid or expired code");
				return;
			}
			navigate({ to: "/device/approve", search: { user_code: formatted } });
		} catch {
			setError("Invalid or expired code");
		} finally {
			setLoading(false);
		}
	}

	return (
		<div className="flex h-full items-center justify-center">
			<div className="w-full max-w-md p-6">
				<div className="mb-6">
					<PageHeader title="Device Authorization" subtitle="Enter the code shown in your terminal" />
				</div>
				<form onSubmit={handleSubmit} className="space-y-3">
					<div className="space-y-1">
						<Input
							type="text"
							value={code}
							onChange={(e) => setCode(e.target.value)}
							placeholder="ABCD-1234"
							maxLength={12}
							inputSize="xl"
							className="text-center font-mono tracking-widest uppercase"
							required
						/>
						{error && <p className="text-red-500 text-xs">{error}</p>}
					</div>
					<Button
						type="submit"
						disabled={loading || !code.trim()}
						size="xl"
						className="w-full"
					>
						{loading ? "Verifying..." : "Continue"}
					</Button>
				</form>
			</div>
		</div>
	);
}
