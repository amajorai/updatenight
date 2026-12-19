"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	type CreateOrganizationError,
	createPublisherErrorMessage,
} from "@updatenight/ui/lib/org-create-error";
import { useState } from "react";

export interface Organization {
	id: string;
	logo?: string | null;
	name: string;
	slug: string;
}

/** Result shape of better-auth's organization.create. */
export interface CreateOrganizationResult {
	data: unknown;
	error: CreateOrganizationError | null;
}

export function toOrgSlug(name: string) {
	return name
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

/**
 * Create organization dialog. Each app passes its own auth client call as
 * `createOrganization`.
 */
export function CreateOrgDialog({
	open,
	onOpenChange,
	onCreated,
	createOrganization,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreated: (org: Organization) => void;
	createOrganization: (input: {
		name: string;
		slug: string;
	}) => Promise<CreateOrganizationResult>;
}) {
	const [name, setName] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const slug = toOrgSlug(name);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!(name.trim() && slug)) {
			return;
		}
		setLoading(true);
		setError(null);
		const { data, error: err } = await createOrganization({
			name: name.trim(),
			slug,
		});
		setLoading(false);
		if (err) {
			setError(createPublisherErrorMessage(err, slug));
			return;
		}
		if (data) {
			onCreated(data as Organization);
			onOpenChange(false);
			setName("");
		}
	};

	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Create publisher</CredenzaTitle>
				</CredenzaHeader>
				<form className="flex flex-col gap-4" onSubmit={handleSubmit}>
					<div className="flex flex-col gap-1.5">
						<Label className="font-medium text-sm" htmlFor="org-name">
							Name
						</Label>
						<Input
							id="org-name"
							onChange={(e) => setName(e.target.value)}
							placeholder="Acme Inc."
							value={name}
						/>
						{slug && (
							<p className="text-muted-foreground text-xs">
								Slug: <span className="font-mono">{slug}</span>
							</p>
						)}
					</div>
					{error && <p className="text-destructive text-xs">{error}</p>}
					<CredenzaFooter>
						<Button
							onClick={() => onOpenChange(false)}
							type="button"
							variant="outline"
						>
							Cancel
						</Button>
						<Button disabled={!slug || loading} type="submit">
							{loading ? "Creating…" : "Create"}
						</Button>
					</CredenzaFooter>
				</form>
			</CredenzaContent>
		</Credenza>
	);
}
