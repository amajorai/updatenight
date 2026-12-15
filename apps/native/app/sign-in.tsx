import { router, Stack, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { AuthForm, type AuthMode } from "@/components/auth-form";

export default function SignInScreen() {
	// The mode lives in the route, so it is the same after Back.
	const params = useLocalSearchParams<{ mode?: string }>();
	const mode: AuthMode = params.mode === "sign-up" ? "sign-up" : "sign-in";
	const signingUp = mode === "sign-up";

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
				options={{ title: signingUp ? "Create account" : "Sign in" }}
			/>
			<KeyboardAwareScrollView
				bottomOffset={24}
				className="flex-1 bg-background"
				contentContainerClassName="px-5 pt-6 pb-10"
				keyboardShouldPersistTaps="handled"
			>
				<View className="mb-6 gap-1">
					<Text className="font-semibold text-2xl text-foreground">
						{signingUp ? "Create your account" : "Welcome back"}
					</Text>
					<Text className="text-muted text-sm">
						{signingUp
							? "Save tools, like posts and keep up with AI news."
							: "Sign in with your email and password."}
					</Text>
				</View>
				<AuthForm
					key={mode}
					mode={mode}
					onDone={close}
					onModeChange={(next) => router.setParams({ mode: next })}
				/>
			</KeyboardAwareScrollView>
		</>
	);
}
