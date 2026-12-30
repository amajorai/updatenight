import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import { type Href, router } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { type ComponentProps, useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";

import { PhoneAlerts } from "@/components/phone-alerts";
import { Avatar, Section, Segmented } from "@/components/ui";
import { useAppTheme } from "@/contexts/app-theme-context";
import { authClient } from "@/lib/auth-client";
import { getOwnProfile } from "@/lib/community-api";
import { leavePhoneAlerts } from "@/lib/phone-push";
import { SITE_URL } from "@/lib/site";
import {
	THEME_PREFERENCE_LABELS,
	THEME_PREFERENCES,
	type ThemePreference,
} from "@/lib/theme";

const APPEARANCE = THEME_PREFERENCES.map((value) => ({
	value,
	label: THEME_PREFERENCE_LABELS[value],
}));

function openSite(path: string) {
	openBrowserAsync(`${SITE_URL}${path}`);
}

function LinkRow({
	icon,
	label,
	onPress,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	onPress: () => void;
}) {
	const muted = useThemeColor("muted");
	return (
		<Pressable
			accessibilityRole="link"
			android_ripple={{ color: "rgba(127,127,127,0.12)" }}
			className="flex-row items-center gap-3 px-4 py-3.5"
			onPress={onPress}
		>
			<Ionicons color={muted} name={icon} size={20} />
			<Text className="flex-1 text-[15px] text-foreground">{label}</Text>
			<Ionicons color={muted} name="open-outline" size={16} />
		</Pressable>
	);
}

export default function ProfileScreen() {
	const queryClient = useQueryClient();
	const { preference, setPreference } = useAppTheme();
	const { data: session, isPending } = authClient.useSession();
	const user = session?.user;
	const [signingOut, setSigningOut] = useState(false);

	const profile = useQuery({
		queryKey: ["own-profile", user?.id],
		queryFn: getOwnProfile,
		enabled: Boolean(user),
	});
	const builder = profile.data?.profile ?? null;

	const signOut = async () => {
		setSigningOut(true);
		try {
			// While the session still works: the next person gets none of these.
			await leavePhoneAlerts();
			await authClient.signOut();
		} catch {
			// No connection: the phone itself has already let go of the session.
		} finally {
			// Likes, saves and the profile were this person's.
			await queryClient.resetQueries();
			setSigningOut(false);
		}
	};

	return (
		<ScrollView
			className="flex-1 bg-background"
			contentContainerClassName="pb-10"
		>
			{isPending && (
				<View className="items-center py-10">
					<Spinner />
				</View>
			)}
			{!isPending && user && (
				<View className="items-center gap-1 px-4 pt-8">
					<Avatar
						name={builder?.displayName || user.name}
						size={72}
						uri={user.image}
					/>
					<Text className="mt-3 font-semibold text-foreground text-xl">
						{builder?.displayName || user.name}
					</Text>
					{builder?.handle ? (
						<Text className="text-muted text-sm">@{builder.handle}</Text>
					) : null}
					{builder?.headline ? (
						<Text className="mt-1 text-center text-foreground text-sm">
							{builder.headline}
						</Text>
					) : null}
				</View>
			)}
			{!(isPending || user) && (
				<View className="items-center gap-2 px-6 pt-10">
					<Image
						accessibilityIgnoresInvertColors
						className="rounded-2xl"
						source={require("@/assets/icon.png")}
						style={{ width: 64, height: 64 }}
					/>
					<Text className="mt-2 font-semibold text-foreground text-xl">
						Update Night
					</Text>
					<Text className="text-center text-muted text-sm">
						Sign in to like posts, save tools and keep your saves on every
						device.
					</Text>
					<View className="mt-4 w-full gap-2">
						<Button
							className="rounded-lg"
							onPress={() => router.push("/sign-in" as Href)}
						>
							<Button.Label>Sign in</Button.Label>
						</Button>
						<Button
							className="rounded-lg"
							onPress={() =>
								router.push({
									pathname: "/sign-in",
									params: { mode: "sign-up" },
								} as Href)
							}
							variant="outline"
						>
							<Button.Label>Create account</Button.Label>
						</Button>
					</View>
				</View>
			)}

			<View className="mt-8 gap-2 px-4">
				<Text className="font-semibold text-muted text-xs uppercase tracking-wider">
					Appearance
				</Text>
				<Segmented<ThemePreference>
					label="Appearance"
					onChange={setPreference}
					options={APPEARANCE}
					value={preference}
				/>
			</View>

			{user ? (
				<Section title="Account">
					{builder?.handle ? (
						<LinkRow
							icon="person-outline"
							label="Your public profile"
							onPress={() =>
								openSite(`/people/${encodeURIComponent(builder.handle)}`)
							}
						/>
					) : null}
					<LinkRow
						icon="settings-outline"
						label="Account settings"
						onPress={() => openSite("/account")}
					/>
				</Section>
			) : null}

			{user ? <PhoneAlerts userId={user.id} /> : null}

			<Section title="Update Night">
				<LinkRow
					icon="globe-outline"
					label="Open updatenight.com"
					onPress={() => openSite("/")}
				/>
				<LinkRow
					icon="pricetag-outline"
					label="Plans and pricing"
					onPress={() => openSite("/pricing")}
				/>
			</Section>

			{user ? (
				<View className="mt-8 px-4">
					<Button
						className="rounded-lg"
						isDisabled={signingOut}
						onPress={signOut}
						variant="danger-soft"
					>
						{signingOut ? (
							<Spinner size="sm" />
						) : (
							<Button.Label>Sign out</Button.Label>
						)}
					</Button>
				</View>
			) : null}

			<Text className="mt-8 text-center text-muted text-xs">
				Version {Constants.expoConfig?.version ?? "1.0.0"}
			</Text>
		</ScrollView>
	);
}
