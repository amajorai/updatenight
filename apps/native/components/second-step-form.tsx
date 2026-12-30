import {
	Button,
	FieldError,
	Input,
	Label,
	Spinner,
	TextField,
} from "heroui-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, type TextInput, View } from "react-native";

import { REQUEST_TIMEOUT_MS } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { errorWords } from "@/lib/error-words";
import {
	isWholeCode,
	type SecondStepMethod,
	secondStepWords,
	typedCode,
} from "@/lib/two-step";
import { useSignedIn } from "@/lib/use-signed-in";

function check(method: SecondStepMethod, code: string) {
	const options = { timeout: REQUEST_TIMEOUT_MS };
	return method === "app"
		? authClient.twoFactor.verifyTotp({ code }, options)
		: authClient.twoFactor.verifyBackupCode({ code }, options);
}

function TextLink({
	disabled,
	label,
	onPress,
}: {
	disabled: boolean;
	label: string;
	onPress: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			disabled={disabled}
			hitSlop={8}
			onPress={onPress}
		>
			<Text className="text-muted text-sm underline">{label}</Text>
		</Pressable>
	);
}

/** The second step of a sign-in with email and password. */
export function SecondStepForm({
	onDone,
	onRestart,
}: {
	onDone: () => void;
	/** Back to the email and password. */
	onRestart: () => void;
}) {
	const signedIn = useSignedIn(onDone);
	const input = useRef<TextInput>(null);
	const sending = useRef(false);
	const [method, setMethod] = useState<SecondStepMethod>("app");
	const [text, setText] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const byApp = method === "app";
	const code = typedCode(method, text);

	// biome-ignore lint/correctness/useExhaustiveDependencies: each way has its own field, and a new one takes the keyboard
	useEffect(() => {
		input.current?.focus();
	}, [method]);

	async function send(typed: string) {
		if (sending.current || !isWholeCode(method, typed)) {
			return;
		}
		sending.current = true;
		setBusy(true);
		setError(null);
		let refusal: string | null = null;
		try {
			const answer = await check(method, typed);
			refusal = answer.error ? secondStepWords(answer.error) : null;
		} catch (failure) {
			// Without a connection there is no answer at all.
			refusal = errorWords(failure);
		}
		sending.current = false;
		setBusy(false);
		if (refusal === null) {
			signedIn("Signed in");
			return;
		}
		setError(refusal);
		// A code of an app is short and changes: the next try types it again.
		if (byApp) {
			setText("");
		}
	}

	function change(next: string) {
		if (!byApp) {
			setText(next);
			return;
		}
		const digits = typedCode("app", next);
		setText(digits);
		if (digits !== code) {
			// The last digit sends it, as on the website.
			send(digits);
		}
	}

	return (
		<View className="gap-4">
			<TextField key={method}>
				<Label>
					{byApp ? "Code from your authenticator app" : "Recovery code"}
				</Label>
				<Input
					autoCapitalize="none"
					autoComplete={byApp ? "one-time-code" : "off"}
					autoCorrect={false}
					keyboardType={byApp ? "number-pad" : "default"}
					onChangeText={change}
					onSubmitEditing={() => send(code)}
					placeholder={byApp ? "123456" : "One of the codes you saved"}
					ref={input}
					returnKeyType="go"
					spellCheck={false}
					textContentType={byApp ? "oneTimeCode" : "none"}
					value={text}
				/>
			</TextField>
			{byApp ? null : (
				<Text className="text-muted text-sm">
					One of the codes you saved at set-up. Each works once.
				</Text>
			)}

			<FieldError isInvalid={Boolean(error)}>{error}</FieldError>

			<Button
				className="rounded-lg"
				isDisabled={busy || !isWholeCode(method, code)}
				onPress={() => send(code)}
			>
				{busy ? (
					<Spinner color="default" size="sm" />
				) : (
					<Button.Label>Confirm</Button.Label>
				)}
			</Button>

			<View className="flex-row flex-wrap justify-between gap-x-4 gap-y-2">
				<TextLink
					disabled={busy}
					label={
						byApp ? "Use a recovery code" : "Use your authenticator app"
					}
					onPress={() => {
						setMethod(byApp ? "recovery" : "app");
						setText("");
						setError(null);
					}}
				/>
				<TextLink disabled={busy} label="Start again" onPress={onRestart} />
			</View>
		</View>
	);
}
