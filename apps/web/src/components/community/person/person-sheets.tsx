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
import type { ReactNode } from "react";
import { personPagePath } from "@/src/lib/person-page";
import { ProfileForm } from "../profile-form";
import { ProjectForm } from "../project-form";
import { MakePublicButton } from "./person-actions";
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
 * The owner's Edit profile and Add project sheets. Which one is open lives
 * in the address (`?sheet=`), so Back closes it and a reload keeps it.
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
				description="Your name, handle and what you build, as people see them."
				onClose={closeSheet}
				open={sheet === "edit"}
				title={profile ? "Edit profile" : "Create your profile"}
			>
				<ProfileForm
					defaultHandle={defaultHandle}
					defaultName={defaultName}
					onSaved={saved}
					profile={profile}
				/>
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
