"use client";

import type {
	BlockedPerson,
	MessageAudience,
	MessageSettings as Settings,
} from "@updatenight/types";
import { MESSAGE_AUDIENCES } from "@updatenight/types";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
	PANEL,
	PANEL_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { apiDelete, apiGet, apiPut } from "@/src/lib/api";
import { useLiveState } from "@/src/lib/live-state";
import { messageError } from "@/src/lib/messages";
import { placeName } from "@/src/lib/names";
import { MESSAGE_SETTINGS_ID } from "./message-settings-id";
import { messageSettings } from "./message-state";

const SETTINGS_PATH = "/api/messages/settings";

const AUDIENCES: Record<MessageAudience, { hint: string; label: string }> = {
	everyone: {
		hint: "A first message from somebody you don't follow waits as a request.",
		label: "Everyone",
	},
	following: {
		hint: "Nobody else can start a conversation with you.",
		label: "People you follow",
	},
	nobody: {
		hint: "Conversations you already have go on.",
		label: "Nobody",
	},
};

function AudienceChoice({ settings }: { settings: Settings }) {
	const name = useId();
	const [saving, setSaving] = useState<MessageAudience | null>(null);
	const chosen = saving ?? settings.allow;

	async function choose(allow: MessageAudience) {
		setSaving(allow);
		try {
			messageSettings.set(
				"me",
				await apiPut<Settings>(SETTINGS_PATH, { allow })
			);
		} catch (error) {
			toast.error(messageError(error, "Not saved. Try again."));
		} finally {
			setSaving(null);
		}
	}

	return (
		<fieldset className="-mx-3" disabled={saving !== null}>
			<legend className="px-3 pb-1 font-medium text-[14px] text-foreground">
				Who can start a conversation with you
			</legend>
			{MESSAGE_AUDIENCES.map((value) => (
				<label
					className={cn(
						"flex cursor-pointer items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-background/60",
						chosen === value && "bg-background/60"
					)}
					key={value}
				>
					<input
						checked={chosen === value}
						className="mt-1 size-4 shrink-0 accent-foreground"
						name={name}
						onChange={() => choose(value)}
						type="radio"
						value={value}
					/>
					<span className="min-w-0">
						<span className="block font-medium text-[14px] text-foreground">
							{AUDIENCES[value].label}
						</span>
						<span className="block text-[13px] text-foreground/55 leading-snug">
							{AUDIENCES[value].hint}
						</span>
					</span>
				</label>
			))}
		</fieldset>
	);
}

function BlockedRow({ person }: { person: BlockedPerson }) {
	const [working, setWorking] = useState(false);

	async function unblock() {
		setWorking(true);
		try {
			await apiDelete(`/api/messages/blocks/${encodeURIComponent(person.id)}`);
			const now = messageSettings.get("me");
			if (now) {
				messageSettings.set("me", {
					...now,
					blocked: now.blocked.filter(({ id }) => id !== person.id),
				});
			}
			toast.success(`${person.name} is unblocked`);
		} catch (error) {
			toast.error(messageError(error, "Could not unblock. Try again."));
			setWorking(false);
		}
	}

	return (
		<li className="flex items-center gap-3 py-2">
			<UserAvatar
				className="size-9 shrink-0"
				image={person.image}
				name={person.name}
			/>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-medium text-[14px] text-foreground">
					{person.name}
				</span>
				<span className="block truncate text-[13px] text-foreground/55">
					Blocked <LocalTime format="shortDate" value={person.since} />
				</span>
			</span>
			<button
				aria-label={`Unblock ${person.name}`}
				className={PANEL_ACTION}
				disabled={working}
				onClick={unblock}
				type="button"
			>
				Unblock
			</button>
		</li>
	);
}

function LoadAgain() {
	const [loading, setLoading] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	async function load() {
		setLoading(true);
		setFailure(null);
		try {
			messageSettings.sync("me", await apiGet<Settings>(SETTINGS_PATH));
		} catch (error) {
			setFailure(
				messageError(error, "That did not work. Try again in a few minutes.")
			);
			setLoading(false);
		}
	}

	return (
		<div className="space-y-3">
			<p className="text-foreground/70 text-sm">
				Your message settings could not be loaded right now.
			</p>
			<button
				className={PANEL_ACTION}
				disabled={loading}
				onClick={load}
				type="button"
			>
				{loading ? "Loading…" : "Try again"}
			</button>
			{failure && (
				<p className="text-destructive text-sm" role="alert">
					{failure}
				</p>
			)}
		</div>
	);
}

/**
 * The Messages section of the account page: who can write to you, and the
 * people you blocked. The page leaves it out while direct messages are off.
 */
export function MessageSettings({
	initial,
}: {
	/** Null when it could not be read; the section then offers a retry. */
	initial: Settings | null;
}) {
	// A change made in this tab wins over the page Back replays from before it.
	const settings = useLiveState(messageSettings, "me") ?? initial;
	return (
		<section aria-labelledby={MESSAGE_SETTINGS_ID} className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-4`} id={MESSAGE_SETTINGS_ID}>
				{placeName("/messages")}
			</h2>
			{settings ? (
				<>
					<AudienceChoice settings={settings} />
					<h3 className="mt-5 font-medium text-[14px] text-foreground">
						Blocked people
					</h3>
					{settings.blocked.length > 0 ? (
						<ul className="mt-1">
							{settings.blocked.map((person) => (
								<BlockedRow key={person.id} person={person} />
							))}
						</ul>
					) : (
						<p className="mt-1 text-[13px] text-foreground/55">
							You have not blocked anybody.
						</p>
					)}
				</>
			) : (
				<LoadAgain />
			)}
		</section>
	);
}
