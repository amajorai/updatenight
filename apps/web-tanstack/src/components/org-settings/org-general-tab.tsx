import { useNavigate } from "@tanstack/react-router";
import { env } from "@updatenight/env/web";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import {
	Credenza,
	CredenzaContent,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { sileo } from "sileo";
import { authClient } from "@/lib/auth-client";
import type { FullOrg } from "./org-shared";

export function GeneralTab({
	org,
	currentRole,
	onOrgUpdated,
}: {
	org: FullOrg;
	currentRole: string;
	onOrgUpdated: (updated: Partial<FullOrg>) => void;
}) {
	const navigate = useNavigate();
	const [name, setName] = useState(org.name);
	const [nameSaving, setNameSaving] = useState(false);
	const [logoUploading, setLogoUploading] = useState(false);
	const [localLogo, setLocalLogo] = useState<string | null | undefined>(org.logo);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deleteConfirm, setDeleteConfirm] = useState("");
	const [deleting, setDeleting] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	const canEdit = currentRole === "owner" || currentRole === "admin";

	async function handleNameSave(e: React.FormEvent) {
		e.preventDefault();
		if (!name.trim() || name === org.name) return;
		setNameSaving(true);
		const { error } = await authClient.organization.update({
			organizationId: org.id,
			data: { name: name.trim() },
		});
		setNameSaving(false);
		if (error) {
			sileo.error({ title: "Failed to update name", description: error.message });
			return;
		}
		onOrgUpdated({ name: name.trim() });
		sileo.success({ title: "Publisher name updated" });
	}

	async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) return;
		setLogoUploading(true);
		try {
			const formData = new FormData();
			formData.append("logo", file);
			const res = await fetch(`${env.VITE_SERVER_URL}/api/organizations/${org.id}/logo`, {
				method: "POST",
				credentials: "include",
				body: formData,
			});
			if (!res.ok) {
				const body = await res.json().catch(() => ({})) as { error?: string };
				sileo.error({ title: "Upload failed", description: body.error ?? "Unknown error" });
				return;
			}
			const data = await res.json() as { logo?: string };
			setLocalLogo(data.logo ?? null);
			onOrgUpdated({ logo: data.logo ?? null });
			sileo.success({ title: "Logo updated" });
		} catch (err) {
			sileo.error({ title: "Upload failed", description: err instanceof Error ? err.message : "Network error" });
		} finally {
			setLogoUploading(false);
			if (fileRef.current) fileRef.current.value = "";
		}
	}

	async function handleLogoRemove() {
		setLogoUploading(true);
		try {
			const res = await fetch(`${env.VITE_SERVER_URL}/api/organizations/${org.id}/logo`, {
				method: "DELETE",
				credentials: "include",
			});
			if (!res.ok) {
				sileo.error({ title: "Remove failed" });
				return;
			}
			setLocalLogo(null);
			onOrgUpdated({ logo: null });
			sileo.success({ title: "Logo removed" });
		} catch {
			sileo.error({ title: "Remove failed" });
		} finally {
			setLogoUploading(false);
		}
	}

	async function handleDelete() {
		if (deleteConfirm !== org.name) return;
		setDeleting(true);
		const { error } = await authClient.organization.delete({ organizationId: org.id });
		setDeleting(false);
		if (error) {
			sileo.error({ title: "Failed to delete", description: error.message });
			return;
		}
		sileo.success({ title: "Publisher team deleted" });
		await authClient.organization.setActive({ organizationId: null });
		navigate({ to: "/" });
	}

	return (
		<div className="space-y-4">
			{/* Logo */}
			<Card size="sm">
				<CardHeader>
					<CardTitle>Logo</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="flex items-center gap-4">
						<DropdownMenu>
							<DropdownMenuTrigger
								className="shrink-0 cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
								disabled={!canEdit || logoUploading}
							>
								<div className="relative h-14 w-14 overflow-hidden rounded-xl">
									<img
										alt={name}
										className="h-full w-full object-cover"
										src={localLogo ?? getDiceBearUrl(org.name)}
									/>
									{logoUploading && (
										<div className="absolute inset-0 flex items-center justify-center bg-black/40">
											<span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
										</div>
									)}
								</div>
							</DropdownMenuTrigger>
							{canEdit && (
								<DropdownMenuContent align="start">
									<DropdownMenuGroup>
										<DropdownMenuItem onClick={() => fileRef.current?.click()}>
											Change logo
										</DropdownMenuItem>
										{localLogo && (
											<DropdownMenuItem
												className="text-destructive focus:text-destructive"
												onClick={handleLogoRemove}
											>
												Remove logo
											</DropdownMenuItem>
										)}
									</DropdownMenuGroup>
								</DropdownMenuContent>
							)}
						</DropdownMenu>
						<div>
							<p className="font-medium text-sm">{org.name}</p>
							<p className="text-muted-foreground text-xs">/{org.slug}</p>
						</div>
					</div>
					<Input
						accept="image/jpeg,image/png,image/webp,image/gif"
						className="hidden"
						onChange={handleLogoChange}
						ref={fileRef}
						type="file"
					/>
				</CardContent>
			</Card>

			{/* Name */}
			<Card size="sm">
				<CardHeader>
					<CardTitle>Publisher name</CardTitle>
				</CardHeader>
				<CardContent>
					<form className="flex gap-2" onSubmit={handleNameSave}>
						<Input
							disabled={!canEdit}
							placeholder="Publisher name"
							value={name}
							onChange={(e) => setName(e.target.value)}
						/>
						{canEdit && (
							<Button disabled={nameSaving || name === org.name || !name.trim()} size="sm" type="submit">
								{nameSaving ? "Saving…" : "Save"}
							</Button>
						)}
					</form>
				</CardContent>
			</Card>

			{/* Danger zone */}
			{currentRole === "owner" && (
				<Card size="sm" className="border border-destructive/20">
					<CardHeader>
						<CardTitle className="text-destructive">Danger Zone</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="flex items-center justify-between">
							<div>
								<p className="text-sm font-medium">Delete organization</p>
								<p className="text-muted-foreground text-xs mt-0.5">
									Permanently deletes the org and all associated data.
								</p>
							</div>
							<Button size="sm" variant="destructive" onClick={() => setDeleteOpen(true)}>
								<Trash2 className="h-3.5 w-3.5" />
								Delete
							</Button>
						</div>
					</CardContent>
				</Card>
			)}

			<Credenza open={deleteOpen} onOpenChange={setDeleteOpen}>
				<CredenzaContent>
					<CredenzaHeader>
						<CredenzaTitle>Delete publisher team</CredenzaTitle>
					</CredenzaHeader>
					<div className="space-y-3">
						<p className="text-sm text-muted-foreground">
							This action cannot be undone. Type <strong className="text-foreground">{org.name}</strong> to confirm.
						</p>
						<Input
							placeholder={org.name}
							value={deleteConfirm}
							onChange={(e) => setDeleteConfirm(e.target.value)}
						/>
					</div>
					<CredenzaFooter>
						<Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancel</Button>
						<Button
							disabled={deleteConfirm !== org.name || deleting}
							variant="destructive"
							onClick={handleDelete}
						>
							{deleting ? "Deleting…" : "Delete publisher team"}
						</Button>
					</CredenzaFooter>
				</CredenzaContent>
			</Credenza>
		</div>
	);
}
