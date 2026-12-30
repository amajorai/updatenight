"use client";

import type { PublicBuilderProfile } from "@updatenight/types";
import { Download, Globe2, PenLine, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { apiPut } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import { profileInput } from "@/src/lib/person-page";
import { usePersonState } from "./use-person-state";

/** Opens the Edit sheet of the owner's page. */
export function EditProfileButton() {
	const { openSheet } = usePersonState();
	return (
		<button
			className={SECONDARY_ACTION}
			onClick={() => openSheet("edit")}
			type="button"
		>
			<PenLine aria-hidden="true" className="size-4" />
			Edit profile
		</button>
	);
}

/** Opens the import: the profile filled from GitHub or a link. */
export function ImportProfileButton() {
	const { openSheet } = usePersonState();
	return (
		<button
			className={SECONDARY_ACTION}
			onClick={() => openSheet("import")}
			type="button"
		>
			<Download aria-hidden="true" className="size-4" />
			Fill from GitHub or a link
		</button>
	);
}

/** The owner's first tile of Projects, the size of a project card. */
export function AddProjectTile() {
	const { openSheet } = usePersonState();
	return (
		<button
			className="flex aspect-[16/11] w-full flex-col items-center justify-center gap-3 rounded-2xl bg-frame text-foreground/70 outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
			onClick={() => openSheet("project")}
			type="button"
		>
			<span className="flex size-11 items-center justify-center rounded-full bg-background">
				<Plus aria-hidden="true" className="size-5" />
			</span>
			<span className="font-medium text-[15px]">Add project</span>
		</button>
	);
}

/** Shows the owner's hidden profile and work to everyone again. */
export function MakePublicButton({
	profile,
	solid = false,
}: {
	profile: PublicBuilderProfile;
	solid?: boolean;
}) {
	const router = useRouter();
	const [saving, setSaving] = useState(false);

	async function makePublic() {
		if (saving) {
			return;
		}
		setSaving(true);
		try {
			await apiPut<PublicBuilderProfile>(
				"/api/community/profile/self",
				profileInput(profile, { isPublic: true })
			);
			toast.success("Your profile is public");
			router.refresh();
		} catch (error) {
			toast.error(
				problemText(error, "Could not make your profile public. Try again.")
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<button
			className={solid ? PRIMARY_ACTION : SECONDARY_ACTION}
			disabled={saving}
			onClick={makePublic}
			type="button"
		>
			<Globe2 aria-hidden="true" className="size-4" />
			{saving ? "Saving..." : "Make public"}
		</button>
	);
}
