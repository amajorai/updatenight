import { Ionicons } from "@expo/vector-icons";
import {
	Avatar,
	Button,
	Chip,
	Separator,
	Surface,
	useThemeColor,
} from "heroui-native";
import { Linking, Text, View } from "react-native";

import { Container } from "@/components/container";
import { SignIn } from "@/components/sign-in";
import { SignUp } from "@/components/sign-up";
import { authClient } from "@/lib/auth-client";
import { SITE_URL } from "@/lib/site";

function ProfileHeader({ name, email }: { name: string; email: string }) {
	const accentColor = useThemeColor("accent");

	return (
		<Surface className="mb-4 rounded-xl p-4" variant="secondary">
			<View className="flex-row items-center gap-4">
				<Avatar alt={name} className="h-14 w-14 bg-accent">
					<Avatar.Fallback>
						<Text className="font-semibold text-accent-foreground text-lg">
							{name.charAt(0).toUpperCase()}
						</Text>
					</Avatar.Fallback>
				</Avatar>
				<View className="flex-1">
					<Text className="font-semibold text-foreground text-lg">{name}</Text>
					<Text className="text-muted text-sm">{email}</Text>
				</View>
			</View>
		</Surface>
	);
}

function GuestView() {
	return (
		<View className="gap-4">
			<View className="mb-2">
				<Text className="mb-1 font-semibold text-foreground text-xl">
					Welcome to Update Night
				</Text>
				<Text className="text-muted text-sm">
					Sign in to save tools, access AI search, and more.
				</Text>
			</View>
			<SignIn />
			<SignUp />
		</View>
	);
}

export default function ProfileScreen() {
	const { data: session } = authClient.useSession();
	const accentColor = useThemeColor("accent");

	const handleSignOut = () => {
		authClient.signOut();
	};

	const handleManageSubscription = () => {
		Linking.openURL(`${SITE_URL}/account`);
	};

	if (!session?.user) {
		return (
			<Container>
				<View className="px-4 py-4">
					<GuestView />
				</View>
			</Container>
		);
	}

	return (
		<Container>
			<View className="px-4 py-4">
				<ProfileHeader
					email={session.user.email}
					name={session.user.name ?? session.user.email}
				/>

				{/* Account section */}
				<View className="mb-4">
					<Text className="mb-3 font-medium text-muted text-xs uppercase tracking-wider">
						Account
					</Text>
					<Surface className="rounded-xl" variant="secondary">
						<View className="overflow-hidden rounded-xl">
							<View className="flex-row items-center gap-3 p-4">
								<Ionicons
									color={accentColor}
									name="card-outline"
									size={20}
								/>
								<View className="flex-1">
									<Text className="font-medium text-foreground">
										Subscription
									</Text>
									<Text className="text-muted text-xs">Manage on web</Text>
								</View>
								<Chip size="sm" variant="secondary">
									Web
								</Chip>
							</View>

							<Separator />

							<View
								className="flex-row items-center gap-3 p-4"
							>
								<Ionicons
									color={accentColor}
									name="mail-outline"
									size={20}
								/>
								<View className="flex-1">
									<Text className="font-medium text-foreground">Email</Text>
									<Text className="text-muted text-xs">{session.user.email}</Text>
								</View>
							</View>
						</View>
					</Surface>
				</View>

				{/* Actions */}
				<View className="mb-4">
					<Text className="mb-3 font-medium text-muted text-xs uppercase tracking-wider">
						Actions
					</Text>
					<View className="gap-3">
						<Button
							onPress={handleManageSubscription}
							variant="secondary"
						>
							<Button.Label>Manage Subscription</Button.Label>
						</Button>

						<Button
							onPress={handleSignOut}
							variant="danger-soft"
						>
							<Button.Label>Sign Out</Button.Label>
						</Button>
					</View>
				</View>

				{/* App info */}
				<View className="mt-4 items-center">
					<Text className="text-muted text-xs">Update Night</Text>
					<Text className="text-muted text-xs">
						Discover AI tools, skills & MCP servers
					</Text>
				</View>
			</View>
		</Container>
	);
}
