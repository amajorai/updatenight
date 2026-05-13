import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

export const Route = createFileRoute("/admin/ingest/bulk")({
	component: BulkIngest,
});

function BulkIngest() {
	const [text, setText] = useState("");
	const [running, setRunning] = useState(false);
	const [result, setResult] = useState<{
		jobId: string;
		urlCount: number;
	} | null>(null);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!text.trim()) {
			return;
		}
		setRunning(true);
		try {
			const res = await fetch("/api/ingest/bulk", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text }),
			});
			const data = (await res.json()) as { jobId: string; urlCount: number };
			setResult(data);
			setText("");
		} catch (err) {
			console.error(err);
		} finally {
			setRunning(false);
		}
	}

	return (
		<div className="max-w-2xl">
			<h1 className="mb-2 font-medium text-foreground text-xl">
				Bulk text paste
			</h1>
			<p className="mb-6 text-sm text-foreground/50">
				Paste text with URLs. The agent extracts each URL and creates candidates
				for review.
			</p>

			{result && (
				<div className="mb-4 rounded-md bg-emerald-500/10 p-4 text-emerald-400 text-sm">
					Job started. ID: <span className="font-mono">{result.jobId}</span>.{" "}
					Found <span className="tabular-nums">{result.urlCount}</span> URLs.
					Check the scrape inbox.
				</div>
			)}

			<form className="space-y-4" onSubmit={handleSubmit}>
				<textarea
					className="w-full resize-y rounded-md bg-foreground/5 px-4 py-3 text-sm text-foreground placeholder:text-foreground/30 focus:outline-none focus:ring-1 focus:ring-[#F5C518]/60"
					onChange={(e) => setText(e.target.value)}
					placeholder="Paste text with URLs here..."
					rows={12}
					value={text}
				/>
				<button
					className="rounded bg-[#F5C518] px-5 py-2.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90 disabled:opacity-50"
					disabled={running || !text.trim()}
					type="submit"
				>
					{running ? "Running..." : "Run agent"}
				</button>
			</form>
		</div>
	);
}
