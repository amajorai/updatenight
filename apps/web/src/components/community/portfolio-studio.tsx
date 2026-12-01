"use client";

import type {
	BuilderPortfolioResult,
	PublicBuilderProfile,
} from "@updatenight/types";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { Check, Globe2, Plus, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	EYEBROW,
	PANEL,
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { apiPost, apiPut } from "@/src/lib/api";
import { commaList, formText } from "@/src/lib/form-values";
import { EmptyState } from "./empty-state";
import {
	FieldLabel,
	ProjectFormFields,
	readProjectForm,
} from "./portfolio-project-fields";
import { ProjectCard } from "./project-card";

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
		const websiteUrl = formText(formData, "websiteUrl");
		const rawAccountType = String(formData.get("accountType") ?? "builder");
		const accountType = rawAccountType === "employer" ? "employer" : "builder";
		const payload = {
			accountType,
			bio: formText(formData, "bio"),
			displayName: formText(formData, "displayName"),
			handle: formText(formData, "handle"),
			headline: formText(formData, "headline"),
			isPublic: formData.get("isPublic") === "on",
			location: formText(formData, "location"),
			openToWork: formData.get("openToWork") === "on",
			skills: commaList(formText(formData, "skills")),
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
			<section className={`${PANEL} sm:p-8`}>
				<p className={EYEBROW}>Your public page</p>
				<h2 className="mt-2 font-display text-[32px] leading-none sm:text-[40px]">
					Build a profile people can find
				</h2>
				<p className="mt-3 max-w-xl text-[15px] text-foreground/55 leading-relaxed">
					Tell teams what you make, add the skills you use, and give every
					project a place to live.
				</p>

				<form className="mt-7 space-y-5" onSubmit={saveProfile}>
					<div className="grid gap-4 sm:grid-cols-2">
						<div>
							<FieldLabel htmlFor="profile-display-name">
								Display name
							</FieldLabel>
							<Input
								defaultValue={profile?.displayName ?? defaultName}
								id="profile-display-name"
								maxLength={80}
								name="displayName"
								required
							/>
						</div>
						<div>
							<FieldLabel htmlFor="profile-handle">Profile handle</FieldLabel>
							<div className="flex h-10 items-center gap-1 rounded-xl border border-border bg-background px-3.5 focus-within:ring-2 focus-within:ring-ring">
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
							<FieldLabel htmlFor="profile-account-type">
								I am here as
							</FieldLabel>
							<NativeSelect
								className="w-full"
								defaultValue={profile?.accountType ?? "builder"}
								id="profile-account-type"
								name="accountType"
							>
								<NativeSelectOption value="builder">Builder</NativeSelectOption>
								<NativeSelectOption value="employer">
									Employer or team
								</NativeSelectOption>
							</NativeSelect>
						</div>
						<div>
							<FieldLabel htmlFor="profile-headline">Headline</FieldLabel>
							<Input
								defaultValue={profile?.headline ?? ""}
								id="profile-headline"
								maxLength={120}
								name="headline"
								placeholder="iOS engineer building thoughtful apps"
							/>
						</div>
						<div>
							<FieldLabel htmlFor="profile-location">Location</FieldLabel>
							<Input
								defaultValue={profile?.location ?? ""}
								id="profile-location"
								maxLength={80}
								name="location"
								placeholder="Singapore or Remote"
							/>
						</div>
						<div>
							<FieldLabel htmlFor="profile-website">Website</FieldLabel>
							<div className="flex h-10 items-center gap-2 rounded-xl border border-border bg-background px-3.5 focus-within:ring-2 focus-within:ring-ring">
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
						<FieldLabel htmlFor="profile-bio">About</FieldLabel>
						<Textarea
							className="min-h-24"
							defaultValue={profile?.bio ?? ""}
							id="profile-bio"
							maxLength={600}
							name="bio"
							placeholder="A short note about the kind of software you make."
						/>
					</div>
					<div>
						<FieldLabel htmlFor="profile-skills">Skills</FieldLabel>
						<Input
							defaultValue={profile?.skills.join(", ") ?? ""}
							id="profile-skills"
							maxLength={360}
							name="skills"
							placeholder="TypeScript, product design, AI"
						/>
						<p className="mt-1.5 text-[12px] text-foreground/45">
							Use commas between skills.
						</p>
					</div>
					<div className="flex flex-col gap-3 rounded-2xl bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
						<label className="flex items-start gap-2.5 text-[13px]">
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
								<span className="mt-1 block text-foreground/50">
									Public profiles can appear in employer searches. Turning this
									off also hides your published work and events.
								</span>
							</span>
						</label>
						<label className="flex shrink-0 items-center gap-2 font-medium text-[13px]">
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
								className={SECONDARY_ACTION}
								href={`/people/${profile.handle}`}
							>
								<Globe2 aria-hidden="true" className="size-4" />
								View public page
							</Link>
						)}
						<button
							className={`${PRIMARY_ACTION} ml-auto`}
							disabled={savingProfile}
							type="submit"
						>
							{profile ? (
								<Check aria-hidden="true" className="size-4" />
							) : (
								<Save aria-hidden="true" className="size-4" />
							)}
							{profileButtonLabel}
						</button>
					</div>
				</form>
			</section>

			<section className={`${PANEL} sm:p-8`}>
				<p className={EYEBROW}>Your work</p>
				<h2 className="mt-2 font-display text-[32px] leading-none sm:text-[40px]">
					Projects worth a closer look
				</h2>
				<p className="mt-3 max-w-xl text-[15px] text-foreground/55 leading-relaxed">
					Add the app, tool, site, or open-source project you want people to
					discover.
				</p>

				<form
					className="mt-7 space-y-4 rounded-2xl bg-background p-4 sm:p-5"
					onSubmit={addProject}
				>
					<ProjectFormFields />
					<div className="flex justify-end">
						<button
							className={PRIMARY_ACTION}
							disabled={savingProject}
							type="submit"
						>
							<Plus aria-hidden="true" className="size-4" />
							{savingProject ? "Adding..." : "Add project"}
						</button>
					</div>
				</form>

				{projects.length > 0 ? (
					<div className="mt-8 grid gap-x-5 gap-y-9 md:grid-cols-2">
						{projects.map((project) => (
							<ProjectCard key={project.id} project={project} />
						))}
					</div>
				) : (
					<div className="mt-6">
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
