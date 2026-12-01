"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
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
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/src/lib/auth-client";
import type { FullOrg } from "./org-settings-types";

export function GeneralTab({
	org,
	currentRole,
	onOrgUpdated,
}: {
	org: FullOrg;
	currentRole: string;
	onOrgUpdated: (updated: Partial<FullOrg>) => void;
}) {
	const router = useRouter();
	const [name, setName] = useState(org.name);
	const [nameSaving, setNameSaving] = useState(false);
	const [logoUploading, setLogoUploading] = useState(false);
	const [localLogo, setLocalLogo] = useState<string | null | undefined>(
		org.logo
	);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deleteConfirm, setDeleteConfirm] = useState("");
	const [deleting, setDeleting] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	const canManage = currentRole === "owner" || currentRole === "admin";

	async function handleNameSave(e: React.FormEvent) {
		e.preventDefault();
		if (!name.trim() || name === org.name) {
			return;
		}
		setNameSaving(true);
		const { error } = await authClient.organization.update({
			organizationId: org.id,
			data: { name: name.trim() },
		});
		setNameSaving(false);
		if (error) {
			toast.error("Failed to update name", { description: error.message });
			return;
		}
		onOrgUpdated({ name: name.trim() });
		toast.success("Organization name updated");
	}

	async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) {
			return;
		}
		setLogoUploading(true);
		try {
			const formData = new FormData();
			formData.append("logo", file);
			const res = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/organizations/${org.id}/logo`,
				{
					method: "POST",
					credentials: "include",
					body: formData,
				}
			);
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as {
					error?: string;
				};
				toast.error("Upload failed", {
					description: body.error ?? "Unknown error",
				});
				return;
			}
			const data = (await res.json()) as { logo?: string };
			setLocalLogo(data.logo ?? null);
			onOrgUpdated({ logo: data.logo ?? null });
			toast.success("Logo updated");
		} catch (err) {
			toast.error("Upload failed", {
				description: err instanceof Error ? err.message : "Network error",
			});
		} finally {
			setLogoUploading(false);
			if (fileRef.current) {
				fileRef.current.value = "";
			}
		}
	}

	async function handleLogoRemove() {
		setLogoUploading(true);
		try {
			const res = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/organizations/${org.id}/logo`,
				{
					method: "DELETE",
					credentials: "include",
				}
			);
			if (!res.ok) {
				toast.error("Remove failed");
				return;
			}
			setLocalLogo(null);
			onOrgUpdated({ logo: null });
			toast.success("Logo removed");
		} catch {
			toast.error("Remove failed");
		} finally {
			setLogoUploading(false);
		}
	}

	async function handleDelete() {
		if (deleteConfirm !== org.name) {
			return;
		}
		setDeleting(true);
		const { error } = await authClient.organization.delete({
			organizationId: org.id,
		});
		setDeleting(false);
		if (error) {
			toast.error("Failed to delete", { description: error.message });
			return;
		}
		toast.success("Organization deleted");
		await authClient.organization.setActive({ organizationId: null });
		router.push("/");
	}

	return (
		<div className="space-y-4">
			<Card className="bg-frame" size="sm">
				<CardHeader>
					<CardTitle>Logo</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="flex items-center gap-4">
						<DropdownMenu>
							<DropdownMenuTrigger
								aria-label="Organization logo actions"
								className="shrink-0 cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
								disabled={!canManage || logoUploading}
							>
								<div className="relative h-14 w-14 overflow-hidden rounded-xl">
									<Image
										alt={name}
										className="h-full w-full object-cover"
										height={56}
										src={localLogo ?? getDiceBearUrl(org.name)}
										width={56}
									/>
									{logoUploading && (
										<div className="absolute inset-0 flex items-center justify-center bg-black/40">
											<span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
										</div>
									)}
								</div>
							</DropdownMenuTrigger>
							{canManage && (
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

			<Card className="bg-frame" size="sm">
				<CardHeader>
					<CardTitle>Organization Name</CardTitle>
				</CardHeader>
				<CardContent>
					<form className="flex gap-2" onSubmit={handleNameSave}>
						<Input
							disabled={!canManage}
							onChange={(e) => setName(e.target.value)}
							placeholder="Organization name"
							value={name}
						/>
						{canManage && (
							<Button
								disabled={nameSaving || name === org.name || !name.trim()}
								size="sm"
								type="submit"
							>
								{nameSaving ? "Saving…" : "Save"}
							</Button>
						)}
					</form>
				</CardContent>
			</Card>

			{currentRole === "owner" && (
				<Card className="border border-destructive/20 bg-frame" size="sm">
					<CardHeader>
						<CardTitle className="text-destructive">Danger Zone</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="flex items-center justify-between">
							<div>
								<p className="font-medium text-sm">Delete organization</p>
								<p className="mt-0.5 text-muted-foreground text-xs">
									Permanently deletes the org and all associated data.
								</p>
							</div>
							<Button
								onClick={() => setDeleteOpen(true)}
								size="sm"
								variant="destructive"
							>
								<Trash2 className="h-3.5 w-3.5" />
								Delete
							</Button>
						</div>
					</CardContent>
				</Card>
			)}

			<Dialog onOpenChange={setDeleteOpen} open={deleteOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete Organization</DialogTitle>
					</DialogHeader>
					<div className="space-y-3">
						<p className="text-muted-foreground text-sm">
							This action cannot be undone. Type{" "}
							<strong className="text-foreground">{org.name}</strong> to
							confirm.
						</p>
						<Input
							onChange={(e) => setDeleteConfirm(e.target.value)}
							placeholder={org.name}
							value={deleteConfirm}
						/>
					</div>
					<DialogFooter>
						<Button onClick={() => setDeleteOpen(false)} variant="outline">
							Cancel
						</Button>
						<Button
							disabled={deleteConfirm !== org.name || deleting}
							onClick={handleDelete}
							variant="destructive"
						>
							{deleting ? "Deleting…" : "Delete Organization"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
