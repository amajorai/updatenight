import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import {
	Button,
	FieldError,
	Input,
	Label,
	Spinner,
	TextField,
	useToast,
} from "heroui-native";
import { useRef, useState } from "react";
import { Pressable, Text, type TextInput, View } from "react-native";
import z from "zod";

import { Turnstile, type TurnstileHandle } from "@/components/turnstile";
import { REQUEST_TIMEOUT_MS } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import {
	CAPTCHA_WORDS,
	captchaFetchOptions,
	TURNSTILE_SITE_KEY,
} from "@/lib/captcha";
import { errorWords } from "@/lib/error-words";
import { SITE_URL } from "@/lib/site";
import { needsSecondStep, TWO_STEP_WORDS } from "@/lib/two-step";

export type AuthMode = "sign-in" | "sign-up";

const email = z
	.string()
	.trim()
	.min(1, "Enter your email")
	.email("Enter a valid email address");
const password = z.string().min(8, "Use at least 8 characters");

const signInSchema = z.object({
	name: z.string(),
	email,
	password: z.string().min(1, "Enter your password"),
});
const signUpSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, "Enter your name")
		.max(80, "Use a shorter name"),
	email,
	password,
});

function firstMessage(error: unknown): string | null {
	if (!error) {
		return null;
	}
	if (typeof error === "string") {
		return error;
	}
	if (Array.isArray(error)) {
		for (const issue of error) {
			const message = firstMessage(issue);
			if (message) {
				return message;
			}
		}
		return null;
	}
	if (typeof error === "object") {
		const { message } = error as { message?: unknown };
		if (typeof message === "string") {
			return message;
		}
		for (const value of Object.values(error)) {
			const nested = firstMessage(value);
			if (nested) {
				return nested;
			}
		}
	}
	return null;
}

/** The auth server's words for a failed try, in plain English. */
function authErrorWords(
	error: { message?: string; status?: number; code?: string } | undefined,
	fallback: string,
): string {
	const code = error?.code ?? "";
	if (code.includes("CAPTCHA") || /captcha/i.test(error?.message ?? "")) {
		return CAPTCHA_WORDS.failed;
	}
	if (code === "INVALID_EMAIL_OR_PASSWORD") {
		return "The email or password is not right.";
	}
	if (
		code === "USER_ALREADY_EXISTS" ||
		code.startsWith("USER_ALREADY_EXISTS")
	) {
		return "An account with this email already exists. Sign in instead.";
	}
	if (error?.status === 429) {
		return "Too many tries. Please wait a minute and try again.";
	}
	return error?.message || fallback;
}

/** Sign in or create an account with email and password. */
export function AuthForm({
	mode,
	onModeChange,
	onDone,
}: {
	mode: AuthMode;
	onModeChange: (mode: AuthMode) => void;
	onDone: () => void;
}) {
	const queryClient = useQueryClient();
	const { toast } = useToast();
	const emailRef = useRef<TextInput>(null);
	const passwordRef = useRef<TextInput>(null);
	const captchaRef = useRef<TurnstileHandle>(null);
	const [captchaToken, setCaptchaToken] = useState<string | null>(null);
	const [serverError, setServerError] = useState<string | null>(null);
	const signingUp = mode === "sign-up";

	const fail = (words: string) => {
		// A token works once: the next try needs a new check.
		captchaRef.current?.reset();
		setServerError(words);
	};

	const form = useForm({
		defaultValues: { name: "", email: "", password: "" },
		validators: { onSubmit: signingUp ? signUpSchema : signInSchema },
		onSubmit: async ({ value }) => {
			setServerError(null);
			if (TURNSTILE_SITE_KEY && !captchaToken) {
				setServerError(CAPTCHA_WORDS.missing);
				return;
			}
			const options = {
				...captchaFetchOptions(captchaToken),
				timeout: REQUEST_TIMEOUT_MS,
			};
			const send = () =>
				signingUp
					? authClient.signUp.email(
							{
								name: value.name.trim(),
								email: value.email.trim(),
								password: value.password,
							},
							options,
						)
					: authClient.signIn.email(
							{ email: value.email.trim(), password: value.password },
							options,
						);
			let answer: Awaited<ReturnType<typeof send>>;
			try {
				answer = await send();
			} catch (error) {
				// Without a connection there is no answer at all.
				fail(errorWords(error));
				return;
			}
			if (answer.error) {
				fail(
					authErrorWords(
						answer.error,
						signingUp ? "Could not create your account." : "Could not sign in.",
					),
				);
				return;
			}
			if (needsSecondStep(answer.data)) {
				fail(TWO_STEP_WORDS);
				return;
			}
			// Likes, saves and the profile now belong to this person. Only after
			// the answer: before it the phone has not stored the session yet.
			queryClient.resetQueries();
			toast.show({
				variant: "success",
				label: signingUp ? "Account created" : "Signed in",
			});
			onDone();
		},
	});
	const submit = () => {
		// Else an old answer hides what is wrong with the fields now.
		setServerError(null);
		form.handleSubmit();
	};

	return (
		<form.Subscribe
			selector={(state) => ({
				isSubmitting: state.isSubmitting,
				validationError: firstMessage(state.errorMap.onSubmit),
			})}
		>
			{({ isSubmitting, validationError }) => {
				const message = serverError ?? validationError;
				return (
					<View className="gap-4">
						{signingUp ? (
							<form.Field name="name">
								{(field) => (
									<TextField>
										<Label>Name</Label>
										<Input
											autoCapitalize="words"
											autoComplete="name"
											onBlur={field.handleBlur}
											onChangeText={field.handleChange}
											onSubmitEditing={() => emailRef.current?.focus()}
											placeholder="Your name"
											returnKeyType="next"
											submitBehavior="submit"
											textContentType="name"
											value={field.state.value}
										/>
									</TextField>
								)}
							</form.Field>
						) : null}

						<form.Field name="email">
							{(field) => (
								<TextField>
									<Label>Email</Label>
									<Input
										autoCapitalize="none"
										autoComplete="email"
										autoCorrect={false}
										keyboardType="email-address"
										onBlur={field.handleBlur}
										onChangeText={field.handleChange}
										onSubmitEditing={() => passwordRef.current?.focus()}
										placeholder="you@example.com"
										ref={emailRef}
										returnKeyType="next"
										submitBehavior="submit"
										textContentType="emailAddress"
										value={field.state.value}
									/>
								</TextField>
							)}
						</form.Field>

						<form.Field name="password">
							{(field) => (
								<TextField>
									<View className="flex-row items-center justify-between">
										<Label>Password</Label>
										{signingUp ? null : (
											<Pressable
												accessibilityRole="link"
												hitSlop={8}
												onPress={() =>
													WebBrowser.openBrowserAsync(
														`${SITE_URL}/forgot-password`,
													)
												}
											>
												<Text className="text-muted text-sm underline">
													Forgot password?
												</Text>
											</Pressable>
										)}
									</View>
									<Input
										autoComplete={signingUp ? "new-password" : "password"}
										onBlur={field.handleBlur}
										onChangeText={field.handleChange}
										onSubmitEditing={submit}
										placeholder={
											signingUp ? "At least 8 characters" : "Your password"
										}
										ref={passwordRef}
										returnKeyType="go"
										secureTextEntry
										textContentType={signingUp ? "newPassword" : "password"}
										value={field.state.value}
									/>
								</TextField>
							)}
						</form.Field>

						{TURNSTILE_SITE_KEY ? (
							<Turnstile
								onToken={setCaptchaToken}
								ref={captchaRef}
								siteKey={TURNSTILE_SITE_KEY}
							/>
						) : null}

						<FieldError isInvalid={Boolean(message)}>{message}</FieldError>

						<Button
							className="rounded-lg"
							isDisabled={isSubmitting}
							onPress={submit}
						>
							{isSubmitting ? (
								<Spinner color="default" size="sm" />
							) : (
								<Button.Label>
									{signingUp ? "Create account" : "Sign in"}
								</Button.Label>
							)}
						</Button>

						<View className="flex-row justify-center gap-1">
							<Text className="text-muted text-sm">
								{signingUp ? "Have an account?" : "New to Update Night?"}
							</Text>
							<Pressable
								accessibilityRole="button"
								hitSlop={8}
								onPress={() => {
									setServerError(null);
									form.reset();
									onModeChange(signingUp ? "sign-in" : "sign-up");
								}}
							>
								<Text className="font-medium text-foreground text-sm underline">
									{signingUp ? "Sign in" : "Create account"}
								</Text>
							</Pressable>
						</View>
					</View>
				);
			}}
		</form.Subscribe>
	);
}
