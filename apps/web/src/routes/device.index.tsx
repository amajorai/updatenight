import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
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
		<div className="flex min-h-screen items-center justify-center p-4">
			<div className="w-full max-w-sm space-y-6">
				<div className="space-y-2 text-center">
					<h1 className="text-2xl font-bold">Device Authorization</h1>
					<p className="text-muted-foreground text-sm">
						Enter the code shown in your terminal to authorize the Update Night
						CLI.
					</p>
				</div>
				<form onSubmit={handleSubmit} className="space-y-4">
					<input
						type="text"
						value={code}
						onChange={(e) => setCode(e.target.value)}
						placeholder="ABCD-1234"
						maxLength={12}
						className="border-input bg-background w-full rounded-md border px-3 py-2 text-center font-mono text-lg tracking-widest uppercase"
						required
					/>
					{error && <p className="text-destructive text-sm">{error}</p>}
					<button
						type="submit"
						disabled={loading || !code.trim()}
						className="bg-primary text-primary-foreground hover:bg-primary/90 w-full rounded-md px-4 py-2 font-medium disabled:opacity-50"
					>
						{loading ? "Verifying..." : "Continue"}
					</button>
				</form>
			</div>
		</div>
	);
}
