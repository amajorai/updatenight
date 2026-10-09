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

export default function SignInForm() {
	const searchParams = useSearchParams();
	const redirect = searchParams.get("redirect") ?? undefined;
	const { isPending } = authClient.useSession();

	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		onSubmit: async ({ value }) => {
			await authClient.signIn.email(
				{
					email: value.email,
					password: value.password,
				},
				{
					onSuccess: () => {
						const dest = safeRedirect(redirect);
						sileo.success({ title: "Sign in successful" });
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
				email: z.email("Invalid email address"),
				password: z.string().min(8, "Password must be at least 8 characters"),
			}),
		},
	});

	if (isPending) {
		return <Loader />;
	}

	const signupHref = redirect
		? `/signup?redirect=${encodeURIComponent(redirect)}`
		: "/signup";

	return (
		<div className="flex h-full items-center justify-center">
			<div className="w-full max-w-md p-6">
				<div className="mb-6">
					<PageHeader subtitle="Sign in to your account" title="Welcome Back" />
				</div>

				<form
					className="space-y-3"
					onSubmit={(e) => {
						e.preventDefault();
						e.stopPropagation();
						form.handleSubmit();
					}}
				>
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
									autoComplete="current-password"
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
								{isSubmitting ? "Signing in..." : "Sign In"}
							</Button>
						)}
					</form.Subscribe>
				</form>

				<div className="mt-4 text-center text-sm">
					<span className="text-muted-foreground">Need an account? </span>
					<Link
						className="text-primary underline-offset-4 hover:underline"
						href={signupHref}
					>
						Create account
					</Link>
				</div>
			</div>
		</div>
	);
}
