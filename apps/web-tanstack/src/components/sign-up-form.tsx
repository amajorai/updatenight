import { useForm } from "@tanstack/react-form";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { sileo } from "sileo";
import z from "zod";

import { authClient } from "@/lib/auth-client";

import Loader from "./loader";
import { PageHeader } from "./page-header";

function getValidationMessage(error: unknown): string | undefined {
	if (typeof error === "string") return error;
	if (error && typeof error === "object" && "message" in error) {
		return String(error.message);
	}
	return undefined;
}

export default function SignUpForm() {
	const navigate = useNavigate();
	const { redirect } = useSearch({ from: "/signup" });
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
						const dest = redirect?.startsWith("/") ? redirect : "/dashboard";
						window.location.href = dest;
						sileo.success({ title: "Sign up successful" });
					},
					onError: (error) => {
						sileo.error({ title: error.error.message || error.error.statusText });
					},
				},
			);
		},
	});

	if (isPending) {
		return <Loader />;
	}

	return (
		<div className="flex h-full items-center justify-center">
			<div className="w-full max-w-md p-6">
				<div className="mb-6">
					<PageHeader title="Create Account" subtitle="Join Update Night" />
				</div>

				<form
					className="space-y-3"
					onSubmit={(e) => {
						e.preventDefault();
						e.stopPropagation();
						form.handleSubmit();
					}}
				>
					<form.Field
						name="name"
						validators={{
							onChange: ({ value }) => value.length < 2 ? "Name must be at least 2 characters" : undefined,
							onSubmit: ({ value }) => value.length < 2 ? "Name must be at least 2 characters" : undefined,
						}}
					>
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
								{field.state.meta.errors.map((error) => {
									const message = getValidationMessage(error);
									return message ? (
										<p className="text-red-500 text-xs" key={message}>{message}</p>
									) : null;
								})}
							</div>
						)}
					</form.Field>

					<form.Field
						name="username"
						validators={{
							onChange: ({ value }) => {
								if (value.length < 3) return "Username must be at least 3 characters";
								if (value.length > 30) return "Username must be at most 30 characters";
								if (!/^[a-z0-9_]+$/.test(value)) return "Only lowercase letters, numbers, and underscores";
								return undefined;
							},
							onSubmit: ({ value }) => {
								if (value.length < 3) return "Username must be at least 3 characters";
								if (value.length > 30) return "Username must be at most 30 characters";
								if (!/^[a-z0-9_]+$/.test(value)) return "Only lowercase letters, numbers, and underscores";
								return undefined;
							},
						}}
					>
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
								{field.state.meta.errors.map((error) => {
									const message = getValidationMessage(error);
									return message ? (
										<p className="text-red-500 text-xs" key={message}>{message}</p>
									) : null;
								})}
							</div>
						)}
					</form.Field>

					<form.Field
						name="email"
						validators={{
							onChange: ({ value }) => z.email().safeParse(value).success ? undefined : "Invalid email address",
							onSubmit: ({ value }) => z.email().safeParse(value).success ? undefined : "Invalid email address",
						}}
					>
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
								{field.state.meta.errors.map((error) => {
									const message = getValidationMessage(error);
									return message ? (
										<p className="text-red-500 text-xs" key={message}>{message}</p>
									) : null;
								})}
							</div>
						)}
					</form.Field>

					<form.Field
						name="password"
						validators={{
							onChange: ({ value }) => value.length < 8 ? "Password must be at least 8 characters" : undefined,
							onSubmit: ({ value }) => value.length < 8 ? "Password must be at least 8 characters" : undefined,
						}}
					>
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
								{field.state.meta.errors.map((error) => {
									const message = getValidationMessage(error);
									return message ? (
										<p className="text-red-500 text-xs" key={message}>{message}</p>
									) : null;
								})}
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
					<span className="text-muted-foreground">Already have an account? </span>
					<Link
						className="text-primary underline-offset-4 hover:underline"
						to="/login"
						search={{ redirect }}
					>
						Sign in
					</Link>
				</div>
			</div>
		</div>
	);
}
