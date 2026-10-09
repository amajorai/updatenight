"use client";

import { useForm } from "@tanstack/react-form";
import { safeRedirect } from "@updatenight/config/security";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { sileo } from "sileo";
import z from "zod";

import { authClient } from "@/src/lib/auth-client";

import Loader from "./loader";
import { PageHeader } from "./page-header";

const USERNAME_REGEX = /^[a-z0-9_]+$/;

export default function SignUpForm() {
	const searchParams = useSearchParams();
	const redirect = searchParams.get("redirect") ?? undefined;
	const { isPending } = authClient.useSession();

	const form = useForm({
		defaultValues: {
			name: "",
			username: "",
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			await authClient.signUp.email(
				{
					email: value.email,
					password: value.password,
					name: value.name,
					username: value.username,
				},
				{
					onSuccess: () => {
						const dest = safeRedirect(redirect);
						sileo.success({ title: "Sign up successful" });
						window.location.href = dest;
					},
					onError: (error) => {
						sileo.error({
							title: error.error.message || error.error.statusText,
						});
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

	if (isPending) {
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

					<form.Subscribe
						selector={(state) => ({
							canSubmit: state.canSubmit,
							isSubmitting: state.isSubmitting,
						})}
					>
						{({ canSubmit, isSubmitting }) => (
							<Button
								className="w-full"
								disabled={!canSubmit || isSubmitting}
								size="xl"
								type="submit"
							>
								{isSubmitting ? "Creating account..." : "Create Account"}
							</Button>
						)}
					</form.Subscribe>
				</form>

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
