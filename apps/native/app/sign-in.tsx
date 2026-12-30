import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { AuthForm, type AuthMode } from "@/components/auth-form";
import { SecondStepForm } from "@/components/second-step-form";

function headingOf(
	mode: AuthMode,
	secondStep: boolean,
): { subtitle: string; title: string } {
	if (secondStep) {
		return {
			subtitle: "Your account asks for a second step.",
			title: "Confirm it is you",
		};
	}
	return mode === "sign-up"
		? {
				subtitle: "Save tools, like posts and keep up with AI news.",
				title: "Create your account",
			}
		: {
				subtitle: "Sign in with your email and password.",
				title: "Welcome back",
			};
}

export default function SignInScreen() {
	// The mode lives in the route, so it is the same after Back.
	const params = useLocalSearchParams<{ mode?: string }>();
	const mode: AuthMode = params.mode === "sign-up" ? "sign-up" : "sign-in";
	const [secondStep, setSecondStep] = useState(false);
	const { subtitle, title } = headingOf(mode, secondStep);

	const close = () => {
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/");
		}
	};

	return (
		<>
			<Stack.Screen
				options={{ title: mode === "sign-up" ? "Create account" : "Sign in" }}
			/>
			<KeyboardAwareScrollView
				bottomOffset={24}
				className="flex-1 bg-background"
				contentContainerClassName="px-5 pt-6 pb-10"
				keyboardShouldPersistTaps="handled"
			>
				<View className="mb-6 gap-1">
					<Text className="font-semibold text-2xl text-foreground">
						{title}
					</Text>
					<Text className="text-muted text-sm">{subtitle}</Text>
				</View>
				{secondStep ? (
					<SecondStepForm
						onDone={close}
						onRestart={() => setSecondStep(false)}
					/>
				) : (
					<AuthForm
						key={mode}
						mode={mode}
						onDone={close}
						onModeChange={(next) => router.setParams({ mode: next })}
						onSecondStep={() => setSecondStep(true)}
					/>
				)}
			</KeyboardAwareScrollView>
		</>
	);
}
