import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ALERT_TYPE_LABELS,
	type AlertType,
	type MyPhoneAlerts,
} from "@updatenight/types/alerts";
import { Button, Switch } from "heroui-native";
import { Linking, Text, View } from "react-native";

import { Section } from "@/components/ui";
import { PUSH_SETUP } from "@/lib/notifications";
import { getPhoneAlerts, savePhoneAlertType } from "@/lib/phone-alerts-api";
import {
	phoneAlertsOn,
	turnOffPhoneAlerts,
	turnOnPhoneAlerts,
} from "@/lib/phone-push";

function SwitchRow({
	label,
	on,
	busy,
	onChange,
}: {
	label: string;
	on: boolean;
	busy: boolean;
	onChange: (on: boolean) => void;
}) {
	return (
		<View className="flex-row items-center gap-3 px-4 py-3">
			<Text className="flex-1 text-[15px] text-foreground">{label}</Text>
			<Switch
				accessibilityLabel={label}
				isDisabled={busy}
				isSelected={on}
				onSelectedChange={onChange}
			/>
		</View>
	);
}

/**
 * The alerts of this phone. Not shown while the server sends none or this
 * build cannot get them. The phone asks for permission after the first tap.
 */
export function PhoneAlerts({ userId }: { userId: string }) {
	const queryClient = useQueryClient();
	const enabled = PUSH_SETUP !== null;
	const alertsKey = ["phone-alerts", userId];
	const deviceKey = ["phone-alerts-device", userId];
	const alerts = useQuery({
		enabled,
		queryFn: getPhoneAlerts,
		queryKey: alertsKey,
	});
	const device = useQuery({
		enabled,
		queryFn: () => phoneAlertsOn(userId),
		queryKey: deviceKey,
	});

	const toggle = useMutation({
		mutationFn: async (on: boolean) => {
			if (on) {
				return await turnOnPhoneAlerts(userId);
			}
			await turnOffPhoneAlerts();
			return "off" as const;
		},
		onSuccess: (state) => {
			queryClient.setQueryData<boolean>(deviceKey, state === "on");
		},
	});
	const saveType = useMutation({
		mutationFn: ({ on, type }: { on: boolean; type: AlertType }) =>
			savePhoneAlertType(type, on),
		onSuccess: (mine) => {
			queryClient.setQueryData<MyPhoneAlerts | null>(alertsKey, mine);
		},
	});

	const mine = alerts.data;
	if (!mine || device.data === undefined) {
		return null;
	}
	const on = device.data;
	const failed = toggle.isError || saveType.isError;
	return (
		<Section title="Alerts">
			<SwitchRow
				busy={toggle.isPending}
				label="Alerts on this phone"
				on={on}
				onChange={(next) => toggle.mutate(next)}
			/>
			{toggle.data === "blocked" ? (
				<View className="gap-2 px-4 pb-3">
					<Text className="text-muted text-sm">
						Notifications for Update Night are off in your phone's settings.
					</Text>
					<Button
						className="self-start rounded-lg"
						onPress={() => Linking.openSettings()}
						size="sm"
						variant="outline"
					>
						<Button.Label>Open settings</Button.Label>
					</Button>
				</View>
			) : null}
			{on
				? mine.kinds.map((type) => (
						<SwitchRow
							busy={saveType.isPending}
							key={type}
							label={ALERT_TYPE_LABELS[type]}
							on={mine.types[type]}
							onChange={(next) => saveType.mutate({ on: next, type })}
						/>
					))
				: null}
			{failed ? (
				<Text className="px-4 pb-3 text-danger text-sm">
					That did not work. Please try again.
				</Text>
			) : null}
		</Section>
	);
}
