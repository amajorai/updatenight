"use client";

import { useForm } from "@tanstack/react-form";
import { getSafeRedirectPath } from "@updatenight/auth/redirect";
import { safeRedirect } from "@updatenight/config/security";
import { GithubMark } from "@updatenight/icons/github";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { Separator } from "@updatenight/ui/components/separator";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import z from "zod";
import { authClient } from "@/src/lib/auth-client";
import { purgeUserData } from "@/src/lib/offline/messages";
import { requireConnection, useOnline } from "@/src/lib/offline/use-online";

import Loader from "./loader";
import { ConnectionNotice } from "./offline/offline-indicator";
import { PageHeader } from "./page-header";

const USERNAME_REGEX = /^[a-z0-9_]+$/;

export default function SignUpForm() {
	const searchParams = useSearchParams();
	const redirect = searchParams.get("redirect") ?? undefined;
	const { isPending } = authClient.useSession();
	const [isMounted, setIsMounted] = useState(false);
	const [isGitHubPending, setIsGitHubPending] = useState(false);
	const online = useOnline();
	const isGitHubAttemptActive = useRef(false);
	// Both checks must pass: the shared guard rejects backslashes and control
	// characters, then the URL parse confirms a same-origin path.
	const safeRedirectPath = getSafeRedirectPath(safeRedirect(redirect));

	useEffect(() => {
		setIsMounted(true);
	}, []);

	const handleGitHubSignIn = async () => {
		if (isGitHubAttemptActive.current || !requireConnection()) {
			return;
		}
		isGitHubAttemptActive.current = true;
		let errorHandled = false;
		const showGitHubError = (message: string) => {
			if (errorHandled) {
				return;
			}
			errorHandled = true;
			isGitHubAttemptActive.current = false;
			setIsGitHubPending(false);
			toast.error(message);
		};
		setIsGitHubPending(true);
		try {
			await authClient.signIn.social(
				{
					callbackURL: `${window.location.origin}${safeRedirectPath}`,
					errorCallbackURL: `${window.location.origin}/signup?redirect=${encodeURIComponent(safeRedirectPath)}`,
					provider: "github",
				},
				{
					onError: (error) => {
						showGitHubError(
							error.error.message || "Unable to continue with GitHub"
						);
					},
				}
			);
		} catch (error) {
			showGitHubError(
				error instanceof Error
					? error.message
					: "Unable to continue with GitHub"
			);
		}
	};

	const form = useForm({
		defaultValues: {
			name: "",
			username: "",
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			if (!requireConnection()) {
				return;
			}
			await authClient.signUp.email(
				{
					email: value.email,
					password: value.password,
					name: value.name,
					username: value.username,
				},
				{
					onSuccess: async () => {
						toast.success("Sign up successful");
						// What was kept for offline use belongs to the visitor before.
						await purgeUserData();
						window.location.href = safeRedirectPath;
					},
					onError: (error) => {
						toast.error(error.error.message || error.error.statusText);
					},
				}
			);
		},
		validators: {
			onSubmit: z.object({
				name: z.string().min(2, "Name must be at least 2 characters"),
				username: z
					.string()
					.min(3, "Username must be at least 3 characters")
					.max(30, "Username must be at most 30 characters")
					.regex(
						USERNAME_REGEX,
						"Only lowercase letters, numbers, and underscores"
					),
				email: z.email("Invalid email address"),
				password: z.string().min(8, "Password must be at least 8 characters"),
			}),
		},
	});

	if (!isMounted || isPending) {
		return <Loader />;
	}

	const loginHref = redirect
		? `/login?redirect=${encodeURIComponent(redirect)}`
		: "/login";

	return (
		<div className="flex h-full items-center justify-center">
			<div className="w-full max-w-md p-6">
				<div className="mb-6">
					<PageHeader subtitle="Join Update Night" title="Create Account" />
				</div>

				<ConnectionNotice className="mb-3" what="Sign up" />

				<form
					className="space-y-3"
					onSubmit={(e) => {
						e.preventDefault();
						e.stopPropagation();
						form.handleSubmit();
					}}
				>
					<form.Field name="name">
						{(field) => (
							<div className="space-y-1">
								<Input
									autoComplete="name"
									id={field.name}
									inputSize="xl"
									name={field.name}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
									placeholder="Full name"
									value={field.state.value}
								/>
								{field.state.meta.errors.map((error) => (
									<p className="text-red-500 text-xs" key={error?.message}>
										{error?.message}
									</p>
								))}
							</div>
						)}
					</form.Field>

					<form.Field name="username">
						{(field) => (
							<div className="space-y-1">
								<div className="relative">
									<span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-foreground/40 text-sm">
										@
									</span>
									<Input
										autoComplete="username"
										className="pl-7"
										id={field.name}
										inputSize="xl"
										name={field.name}
										onBlur={field.handleBlur}
										onChange={(e) =>
											field.handleChange(e.target.value.toLowerCase())
										}
										placeholder="yourhandle"
										type="text"
										value={field.state.value}
									/>
								</div>
								{field.state.meta.errors.map((error) => (
									<p className="text-red-500 text-xs" key={error?.message}>
										{error?.message}
									</p>
								))}
							</div>
						)}
					</form.Field>

					<form.Field name="email">
						{(field) => (
							<div className="space-y-1">
								<Input
									autoComplete="email"
									id={field.name}
									inputSize="xl"
									name={field.name}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
									placeholder="Email"
									type="email"
									value={field.state.value}
								/>
								{field.state.meta.errors.map((error) => (
									<p className="text-red-500 text-xs" key={error?.message}>
										{error?.message}
									</p>
								))}
							</div>
						)}
					</form.Field>

					<form.Field name="password">
						{(field) => (
							<div className="space-y-1">
								<Input
									autoComplete="new-password"
									id={field.name}
									inputSize="xl"
									name={field.name}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
									placeholder="Password"
									type="password"
									value={field.state.value}
								/>
								{field.state.meta.errors.map((error) => (
									<p className="text-red-500 text-xs" key={error?.message}>
										{error?.message}
									</p>
								))}
							</div>
						)}
					</form.Field>

					<form.Subscribe selector={(state) => state.isSubmitting}>
						{(isSubmitting) => (
							<Button
								className="w-full"
								disabled={isSubmitting || !online}
								size="xl"
								type="submit"
							>
								{isSubmitting ? "Creating account..." : "Create Account"}
							</Button>
						)}
					</form.Subscribe>
				</form>

				<div className="my-5 flex items-center gap-3 text-muted-foreground text-xs">
					<Separator aria-hidden="true" className="flex-1" />
					<span>OR</span>
					<Separator aria-hidden="true" className="flex-1" />
				</div>

				<Button
					className="w-full"
					data-testid="github-oauth-button"
					disabled={isGitHubPending || !online}
					onClick={handleGitHubSignIn}
					size="xl"
					type="button"
					variant="outline"
				>
					<GithubMark aria-hidden="true" className="size-5" />
					{isGitHubPending ? "Connecting to GitHub..." : "Continue with GitHub"}
				</Button>

				<div className="mt-4 text-center text-sm">
					<span className="text-muted-foreground">
						Already have an account?{" "}
					</span>
					<Link
						className="text-primary underline-offset-4 hover:underline"
						href={loginHref}
					>
						Sign in
					</Link>
				</div>
			</div>
		</div>
	);
}
