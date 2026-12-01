"use client";

import { JobStatusFeedback } from "@updatenight/ui/components/admin/scrape/scrape-shared";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { useImportJob } from "@updatenight/ui/hooks/admin/use-import-job";
import type {
	ComponentLibraryImportInput,
	ScrapeApi,
} from "@updatenight/ui/lib/admin/scrape";
import { type FormEvent, memo, useState } from "react";

/** Imports a component library from its public component index page. */
export const ComponentLibraryImportSection = memo(
	function ComponentLibraryImportSection({
		importLibrary,
		poll,
	}: {
		importLibrary: (
			input: ComponentLibraryImportInput
		) => Promise<{ jobId: string }>;
		poll: ScrapeApi["jobStatus"];
	}) {
		const [name, setName] = useState("");
		const [componentsUrl, setComponentsUrl] = useState("");
		const [homepageUrl, setHomepageUrl] = useState("");
		const [repoUrl, setRepoUrl] = useState("");
		const job = useImportJob(poll);

		async function handleSubmit(event: FormEvent) {
			event.preventDefault();
			if (!(name.trim() && componentsUrl.trim())) {
				return;
			}
			await job.run(() =>
				importLibrary({
					name: name.trim(),
					componentsUrl: componentsUrl.trim(),
					...(homepageUrl.trim() ? { homepageUrl: homepageUrl.trim() } : {}),
					...(repoUrl.trim() ? { repoUrl: repoUrl.trim() } : {}),
				})
			);
		}

		return (
			<section>
				<h2 className="mb-2 font-medium text-foreground text-lg tracking-[-0.01em]">
					Component library
				</h2>
				<p className="mb-4 max-w-2xl text-[15px] text-muted-foreground leading-relaxed">
					Paste a library name and public HTTPS component index URL. We discover
					direct component links on the same site, create draft child entries,
					and attach registered live demos or component-specific safe image and
					video previews. Pages without a preview stay draft until you add one
					in Admin → Entries.
				</p>
				<form className="max-w-2xl space-y-3" onSubmit={handleSubmit}>
					<label
						className="block space-y-1.5 text-[14px] text-muted-foreground"
						htmlFor="component-library-name"
					>
						<span>Library name</span>
						<Input
							id="component-library-name"
							maxLength={120}
							onChange={(event) => setName(event.target.value)}
							placeholder="shadcn/ui"
							required
							value={name}
						/>
					</label>
					<label
						className="block space-y-1.5 text-[14px] text-muted-foreground"
						htmlFor="component-library-index-url"
					>
						<span>Component index URL</span>
						<Input
							id="component-library-index-url"
							maxLength={2048}
							onChange={(event) => setComponentsUrl(event.target.value)}
							placeholder="https://ui.shadcn.com/docs/components"
							required
							type="url"
							value={componentsUrl}
						/>
					</label>
					<div className="grid gap-3 sm:grid-cols-2">
						<label
							className="block space-y-1.5 text-[14px] text-muted-foreground"
							htmlFor="component-library-homepage-url"
						>
							<span>Library homepage (optional)</span>
							<Input
								id="component-library-homepage-url"
								onChange={(event) => setHomepageUrl(event.target.value)}
								placeholder="https://ui.shadcn.com"
								type="url"
								value={homepageUrl}
							/>
						</label>
						<label
							className="block space-y-1.5 text-[14px] text-muted-foreground"
							htmlFor="component-library-repo-url"
						>
							<span>Repository (optional)</span>
							<Input
								id="component-library-repo-url"
								onChange={(event) => setRepoUrl(event.target.value)}
								placeholder="https://github.com/shadcn-ui/ui"
								type="url"
								value={repoUrl}
							/>
						</label>
					</div>
					<div className="flex items-center gap-3">
						<Button
							disabled={job.importing || !name.trim() || !componentsUrl.trim()}
							size="sm"
							type="submit"
						>
							{job.importing ? "Importing…" : "Import library"}
						</Button>
						{job.status && <JobStatusFeedback status={job.status} />}
					</div>
				</form>
			</section>
		);
	}
);
