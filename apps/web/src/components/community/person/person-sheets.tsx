"use client";

import type { PublicBuilderProfile } from "@updatenight/types";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";
import { ImportPanel } from "@/src/components/profile-import/import-panel";
import { personPagePath, profileInput } from "@/src/lib/person-page";
import { newProfileInput } from "@/src/lib/profile-import";
import { ProfileForm, readProfileForm } from "../profile-form";
import { ProjectForm } from "../project-form";
import { ImportProfileButton, MakePublicButton } from "./person-actions";
import { usePersonState } from "./use-person-state";

/** Below the header the form scrolls inside the sheet. */
const SHEET_BODY = "sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:px-6 sm:pb-6";

function Sheet({
	children,
	description,
	onClose,
	open,
	title,
}: {
	children: ReactNode;
	description: string;
	onClose: () => void;
	open: boolean;
	title: string;
}) {
	return (
		<Credenza
			// The sheet is in the address, which already gives Back its step.
			backStep={false}
			onOpenChange={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<CredenzaContent className="data-[side=right]:sm:max-w-lg" side="right">
				<CredenzaHeader>
					<CredenzaTitle>{title}</CredenzaTitle>
					<CredenzaDescription>{description}</CredenzaDescription>
				</CredenzaHeader>
				<div className={SHEET_BODY}>{children}</div>
			</CredenzaContent>
		</Credenza>
	);
}

/**
 * The owner's Edit profile, import and Add project sheets. Which one is open
 * lives in the address (`?sheet=`), so Back closes it and a reload keeps it.
 */
export function PersonSheets({
	defaultHandle,
	defaultName,
	profile,
}: {
	defaultHandle: string;
	defaultName: string;
	/** Null before the owner has saved a profile. */
	profile: PublicBuilderProfile | null;
}) {
	const router = useRouter();
	const { closeSheet, openSheet, sheet, tab } = usePersonState();
	const form = useRef<HTMLDivElement>(null);
	/** Saved by an import that stays open because some projects are left. */
	const unseen = useRef<PublicBuilderProfile | null>(null);

	/** What the form holds now, so an import keeps what was typed in it. */
	function currentInput() {
		const typed = form.current?.querySelector("form");
		if (typed) {
			return readProfileForm(new FormData(typed));
		}
		return profile
			? profileInput(profile)
			: newProfileInput(defaultHandle, defaultName);
	}

	function saved(next: PublicBuilderProfile) {
		if (next.handle === profile?.handle) {
			closeSheet();
			router.refresh();
			return;
		}
		// A first profile or a new handle: the page moves to its address.
		router.replace(personPagePath(next.handle, { tab }), { scroll: false });
		router.refresh();
	}

	// However the sheet closed, the page then shows what the import saved.
	useEffect(() => {
		const next = unseen.current;
		if (sheet !== null || !next) {
			return;
		}
		unseen.current = null;
		if (next.handle !== profile?.handle) {
			router.replace(personPagePath(next.handle, { tab }), { scroll: false });
		}
		router.refresh();
	}, [profile?.handle, router, sheet, tab]);

	const isImport = sheet === "import";
	let profileTitle = profile ? "Edit profile" : "Create your profile";
	if (isImport) {
		profileTitle = "Fill your profile";
	}

	let projectBody: ReactNode;
	if (profile?.isPublic) {
		projectBody = (
			<ProjectForm
				onAdded={() => {
					closeSheet();
					router.refresh();
				}}
			/>
		);
	} else {
		projectBody = (
			<div className="space-y-4">
				<p className="text-[14px] text-foreground/70">
					{profile
						? "Your profile is hidden. Make it public to add projects."
						: "Save your profile first, then add projects to it."}
				</p>
				{profile ? (
					<MakePublicButton profile={profile} solid />
				) : (
					<button
						className="font-medium text-[14px] underline underline-offset-4"
						onClick={() => openSheet("edit")}
						type="button"
					>
						Edit profile
					</button>
				)}
			</div>
		);
	}

	return (
		<>
			<Sheet
				description={
					isImport
						? "Pick what to keep. Nothing is saved before you press Save."
						: "Your name, handle and what you build, as people see them."
				}
				onClose={closeSheet}
				open={sheet === "edit" || isImport}
				title={profileTitle}
			>
				<div className="space-y-5" hidden={isImport} ref={form}>
					<ImportProfileButton />
					<ProfileForm
						defaultHandle={defaultHandle}
						defaultName={defaultName}
						onSaved={saved}
						profile={profile}
					/>
				</div>
				{isImport && (
					<ImportPanel
						getBase={currentInput}
						onEdit={() => openSheet("edit")}
						onPartlySaved={(next) => {
							unseen.current = next;
						}}
						onSaved={(next) => {
							unseen.current = null;
							saved(next);
						}}
						profile={profile}
					/>
				)}
			</Sheet>
			<Sheet
				description="It shows first under Projects on your page."
				onClose={closeSheet}
				open={sheet === "project"}
				title="Add project"
			>
				{projectBody}
			</Sheet>
		</>
	);
}
