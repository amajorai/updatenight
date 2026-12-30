"use client";

import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
	PANEL_FIELD,
} from "@/src/components/gallery/gallery-classes";
import { accountProfileChange } from "@/src/lib/account-profile";
import { connectionMessage } from "@/src/lib/offline/online";
import { updateProfileAction } from "@/src/lib/profile-actions";

/** The small label over a field. */
const FIELD_LABEL = "mb-1.5 block text-[13px] text-muted-foreground";

/** The name and username of the account, opened by Edit profile on /account. */
export function AccountProfileForm({
	name,
	onClose,
	username,
}: {
	name: string;
	/** After Save went through, and on Cancel. */
	onClose: () => void;
	username: string;
}) {
	const router = useRouter();
	const [nameValue, setNameValue] = useState(name);
	const [usernameValue, setUsernameValue] = useState(username);
	const [saving, setSaving] = useState(false);

	async function save(): Promise<{ problem?: string }> {
		const form = accountProfileChange(
			{ name: nameValue, username: usernameValue },
			{ name, username }
		);
		if ("problem" in form) {
			return form;
		}
		try {
			return await updateProfileAction(form.change);
		} catch {
			return { problem: connectionMessage("Please try again.") };
		}
	}

	async function onSubmit(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		const { problem } = await save();
		setSaving(false);
		if (problem) {
			toast.error("Profile update failed", { description: problem });
			return;
		}
		onClose();
		router.refresh();
		toast.success("Profile updated");
	}

	return (
		<form className="min-w-0 flex-1" onSubmit={onSubmit}>
			<div className="grid gap-3 sm:grid-cols-2">
				<div>
					<label className={FIELD_LABEL} htmlFor="account-name">
						Name
					</label>
					<Input
						className={PANEL_FIELD}
						id="account-name"
						onChange={(e) => setNameValue(e.target.value)}
						placeholder="Name"
						type="text"
						value={nameValue}
					/>
				</div>
				<div>
					<label className={FIELD_LABEL} htmlFor="account-username">
						Username
					</label>
					<div className="relative">
						<span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted-foreground text-sm">
							@
						</span>
						<Input
							className={cn(PANEL_FIELD, "pl-8")}
							id="account-username"
							onChange={(e) => setUsernameValue(e.target.value.toLowerCase())}
							placeholder="username"
							type="text"
							value={usernameValue}
						/>
					</div>
				</div>
			</div>
			<div className="mt-4 flex flex-wrap gap-2">
				<button className={PANEL_ACTION_SOLID} disabled={saving} type="submit">
					Save
				</button>
				<button className={PANEL_ACTION} onClick={onClose} type="button">
					Cancel
				</button>
			</div>
		</form>
	);
}
