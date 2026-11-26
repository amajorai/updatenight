"use client";

import type {
	BuildCoverStyle,
	BuilderPortfolioResult,
	BuildProjectType,
	PublicBuilderProfile,
} from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { Check, Globe2, Plus, Save, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiPost, apiPut } from "@/src/lib/api";
import { EmptyState } from "./empty-state";
import { ProjectCard } from "./project-card";

const fieldClass =
	"h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-ring";
const textareaClass =
	"min-h-24 w-full resize-y rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-ring";

interface ProjectPayload {
	category: string;
	coverStyle: BuildCoverStyle;
	demoUrl?: string;
	description: string;
	sourceUrl?: string;
	tagline: string;
	tags: string[];
	title: string;
	type: BuildProjectType;
}

function formText(formData: FormData, name: string): string {
	return String(formData.get(name) ?? "").trim();
}

function parseProjectType(value: string): BuildProjectType {
	if (value === "tool" || value === "website" || value === "open-source") {
		return value;
	}
	return "app";
}

function parseCoverStyle(value: string): BuildCoverStyle {
	if (value === "orange" || value === "mint" || value === "blue") {
		return value;
	}
	return "violet";
}

function readProjectForm(formData: FormData): ProjectPayload {
	return {
		category: formText(formData, "category"),
		coverStyle: parseCoverStyle(formText(formData, "coverStyle")),
		description: formText(formData, "description"),
		demoUrl: formText(formData, "demoUrl") || undefined,
		sourceUrl: formText(formData, "sourceUrl") || undefined,
		tags: formText(formData, "tags")
			.split(",")
			.map((tag) => tag.trim())
			.filter(Boolean),
		tagline: formText(formData, "tagline"),
		title: formText(formData, "title"),
		type: parseProjectType(formText(formData, "type")),
	};
}

export function PortfolioStudio({
	defaultHandle,
	defaultName,
	initialData,
}: {
	defaultHandle: string;
	defaultName: string;
	initialData: BuilderPortfolioResult;
}) {
	const router = useRouter();
	const [profile, setProfile] = useState(initialData.profile);
	const [projects, setProjects] = useState(initialData.projects);
	const [savingProfile, setSavingProfile] = useState(false);
	const [savingProject, setSavingProject] = useState(false);
	let profileButtonLabel = profile ? "Save profile" : "Create profile";
	if (savingProfile) {
		profileButtonLabel = "Saving...";
	}

	useEffect(() => {
		setProfile(initialData.profile);
		setProjects(initialData.projects);
	}, [initialData]);

	async function saveProfile(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (savingProfile) {
			return;
		}
		const formData = new FormData(event.currentTarget);
		const websiteUrl = String(formData.get("websiteUrl") ?? "").trim();
		const rawAccountType = String(formData.get("accountType") ?? "builder");
		const accountType = rawAccountType === "employer" ? "employer" : "builder";
		const payload = {
			accountType,
			bio: String(formData.get("bio") ?? "").trim(),
			displayName: String(formData.get("displayName") ?? "").trim(),
			handle: String(formData.get("handle") ?? "").trim(),
			headline: String(formData.get("headline") ?? "").trim(),
			isPublic: formData.get("isPublic") === "on",
			location: String(formData.get("location") ?? "").trim(),
			openToWork: formData.get("openToWork") === "on",
			skills: String(formData.get("skills") ?? "")
				.split(",")
				.map((skill) => skill.trim())
				.filter(Boolean),
			websiteUrl: websiteUrl || undefined,
		};

		setSavingProfile(true);
		try {
			const saved = await apiPut<PublicBuilderProfile>(
				"/api/community/profile/self",
				payload
			);
			setProfile(saved);
			toast.success("Your public profile is saved");
			router.refresh();
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not save profile."
			);
		} finally {
			setSavingProfile(false);
		}
	}

	async function addProject(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (savingProject) {
			return;
		}
		const form = event.currentTarget;
		const payload = readProjectForm(new FormData(event.currentTarget));

		setSavingProject(true);
		try {
			await apiPost<{ id: string }>("/api/community/projects", payload);
			form.reset();
			toast.success("Project added to your portfolio");
			router.refresh();
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Could not add project.";
			if (message.includes("409")) {
				toast.error("Save a public profile before adding work.");
				return;
			}
			toast.error(message);
		} finally {
			setSavingProject(false);
		}
	}

	return (
		<div className="space-y-8">
			<section className="rounded-2xl border border-border/70 bg-card p-5 sm:p-7">
				<div className="flex items-start gap-4">
					<div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-foreground text-background">
						<UserRound className="size-5" />
					</div>
					<div className="min-w-0">
						<p className="font-medium text-[10px] text-foreground/45 uppercase tracking-[0.14em]">
							Your public page
						</p>
						<h2 className="mt-1 font-semibold text-xl tracking-tight">
							Build a profile people can find
						</h2>
						<p className="mt-1.5 max-w-xl text-foreground/55 text-sm leading-relaxed">
							Tell teams what you make, add the skills you use, and give every
							project a place to live.
						</p>
					</div>
				</div>

				<form className="mt-6 space-y-5" onSubmit={saveProfile}>
					<div className="grid gap-4 sm:grid-cols-2">
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="profile-display-name"
							>
								Display name
							</label>
							<input
								className={fieldClass}
								defaultValue={profile?.displayName ?? defaultName}
								id="profile-display-name"
								maxLength={80}
								name="displayName"
								required
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="profile-handle"
							>
								Profile handle
							</label>
							<div className="flex h-10 items-center gap-1 rounded-lg border border-border bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
								<span className="text-foreground/40 text-sm">@</span>
								<input
									className="min-w-0 flex-1 bg-transparent text-sm outline-none"
									defaultValue={profile?.handle ?? defaultHandle}
									id="profile-handle"
									maxLength={24}
									minLength={3}
									name="handle"
									pattern="[a-zA-Z0-9_-]+"
									required
								/>
							</div>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="profile-account-type"
							>
								I am here as
							</label>
							<select
								className={fieldClass}
								defaultValue={profile?.accountType ?? "builder"}
								id="profile-account-type"
								name="accountType"
							>
								<option value="builder">Builder</option>
								<option value="employer">Employer or team</option>
							</select>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="profile-headline"
							>
								Headline
							</label>
							<input
								className={fieldClass}
								defaultValue={profile?.headline ?? ""}
								id="profile-headline"
								maxLength={120}
								name="headline"
								placeholder="iOS engineer building thoughtful apps"
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="profile-location"
							>
								Location
							</label>
							<input
								className={fieldClass}
								defaultValue={profile?.location ?? ""}
								id="profile-location"
								maxLength={80}
								name="location"
								placeholder="Singapore or Remote"
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="profile-website"
							>
								Website
							</label>
							<div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
								<Globe2 className="size-3.5 shrink-0 text-foreground/35" />
								<input
									className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-foreground/35"
									defaultValue={profile?.websiteUrl ?? ""}
									id="profile-website"
									name="websiteUrl"
									placeholder="https://"
									type="url"
								/>
							</div>
						</div>
					</div>
					<div>
						<label
							className="mb-1.5 block font-medium text-xs"
							htmlFor="profile-bio"
						>
							About
						</label>
						<textarea
							className={textareaClass}
							defaultValue={profile?.bio ?? ""}
							id="profile-bio"
							maxLength={600}
							name="bio"
							placeholder="A short note about the kind of software you make."
						/>
					</div>
					<div>
						<label
							className="mb-1.5 block font-medium text-xs"
							htmlFor="profile-skills"
						>
							Skills
						</label>
						<input
							className={fieldClass}
							defaultValue={profile?.skills.join(", ") ?? ""}
							id="profile-skills"
							maxLength={360}
							name="skills"
							placeholder="TypeScript, product design, AI"
						/>
						<p className="mt-1.5 text-[10px] text-foreground/40">
							Use commas between skills.
						</p>
					</div>
					<div className="flex flex-col gap-3 rounded-xl bg-foreground/[0.035] p-3.5 sm:flex-row sm:items-center sm:justify-between">
						<label className="flex items-start gap-2.5 text-xs">
							<input
								className="mt-0.5 size-4 accent-foreground"
								defaultChecked={profile?.isPublic ?? true}
								name="isPublic"
								type="checkbox"
							/>
							<span>
								<span className="block font-medium">
									Show my profile in public discovery
								</span>
								<span className="mt-1 block text-foreground/45">
									Public profiles can appear in employer searches. Turning this
									off also hides your published work and events.
								</span>
							</span>
						</label>
						<label className="flex shrink-0 items-center gap-2 font-medium text-xs">
							<input
								className="size-4 accent-foreground"
								defaultChecked={profile?.openToWork ?? false}
								name="openToWork"
								type="checkbox"
							/>
							Open to opportunities
						</label>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-3">
						{profile?.isPublic && (
							<Link
								className="inline-flex items-center gap-1 text-foreground/50 text-xs hover:text-foreground"
								href={`/people/${profile.handle}`}
							>
								<Globe2 className="size-3.5" />
								View public page
							</Link>
						)}
						<Button
							className="ml-auto"
							disabled={savingProfile}
							size="sm"
							type="submit"
						>
							{profile ? (
								<Check className="size-3.5" />
							) : (
								<Save className="size-3.5" />
							)}
							{profileButtonLabel}
						</Button>
					</div>
				</form>
			</section>

			<section className="rounded-2xl border border-border/70 bg-card p-5 sm:p-7">
				<div className="flex items-start justify-between gap-4">
					<div>
						<p className="font-medium text-[10px] text-foreground/45 uppercase tracking-[0.14em]">
							Your work
						</p>
						<h2 className="mt-1 font-semibold text-xl tracking-tight">
							Projects worth a closer look
						</h2>
						<p className="mt-1.5 text-foreground/55 text-sm">
							Add the app, tool, site, or open-source project you want people to
							discover.
						</p>
					</div>
				</div>

				<form
					className="mt-5 space-y-4 rounded-xl bg-foreground/[0.025] p-4"
					onSubmit={addProject}
				>
					<div className="grid gap-3 sm:grid-cols-2">
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-title"
							>
								Project name
							</label>
							<input
								className={fieldClass}
								id="project-title"
								maxLength={100}
								name="title"
								placeholder="Orchid"
								required
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-type"
							>
								What is it?
							</label>
							<select className={fieldClass} id="project-type" name="type">
								<option value="app">App</option>
								<option value="tool">Developer tool</option>
								<option value="website">Website</option>
								<option value="open-source">Open source project</option>
							</select>
						</div>
						<div className="sm:col-span-2">
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-tagline"
							>
								One-line description
							</label>
							<input
								className={fieldClass}
								id="project-tagline"
								maxLength={180}
								name="tagline"
								placeholder="A calmer way to plan your week."
								required
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-category"
							>
								Category
							</label>
							<input
								className={fieldClass}
								id="project-category"
								maxLength={48}
								name="category"
								placeholder="Productivity"
								required
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-tags"
							>
								Tags
							</label>
							<input
								className={fieldClass}
								id="project-tags"
								maxLength={260}
								name="tags"
								placeholder="AI, iOS, open source"
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-demo-url"
							>
								Live project link
							</label>
							<input
								className={fieldClass}
								id="project-demo-url"
								name="demoUrl"
								placeholder="https://example.com"
								type="url"
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-source-url"
							>
								Source code
							</label>
							<input
								className={fieldClass}
								id="project-source-url"
								name="sourceUrl"
								placeholder="https://github.com/you/project"
								type="url"
							/>
						</div>
						<div className="sm:col-span-2">
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-description"
							>
								What did you build?
							</label>
							<textarea
								className={textareaClass}
								id="project-description"
								maxLength={2400}
								name="description"
								placeholder="Explain what it does, who it is for, and how you built it."
								required
							/>
						</div>
						<div>
							<label
								className="mb-1.5 block font-medium text-xs"
								htmlFor="project-cover-style"
							>
								Card color
							</label>
							<select
								className={fieldClass}
								id="project-cover-style"
								name="coverStyle"
							>
								<option value="violet">Violet</option>
								<option value="blue">Blue</option>
								<option value="mint">Mint</option>
								<option value="orange">Orange</option>
							</select>
						</div>
					</div>
					<div className="flex justify-end">
						<Button disabled={savingProject} size="sm" type="submit">
							<Plus className="size-3.5" />
							{savingProject ? "Adding..." : "Add project"}
						</Button>
					</div>
				</form>

				{projects.length > 0 ? (
					<div className="mt-6 grid gap-4 md:grid-cols-2">
						{projects.map((project) => (
							<ProjectCard key={project.id} project={project} />
						))}
					</div>
				) : (
					<div className="mt-5">
						<EmptyState
							actionHref="/projects"
							actionLabel="Explore projects"
							description="Your first project will show up here and on the public project wall."
							icon={Plus}
							title="Your portfolio starts with a project"
						/>
					</div>
				)}
			</section>
		</div>
	);
}
