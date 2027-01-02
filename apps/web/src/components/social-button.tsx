import { Button } from "@updatenight/ui/components/button";
import type { ReactNode } from "react";

/** The look of "Continue with GitHub" and "Continue with Google". */
export function SocialButton({
	disabled,
	icon,
	isPending,
	name,
	onPress,
	short,
	testId,
}: {
	disabled: boolean;
	icon: ReactNode;
	isPending: boolean;
	/** The service, as people know it. */
	name: string;
	onPress: () => void;
	/** Only the name, beside another button. */
	short: boolean;
	testId: string;
}) {
	const label = short ? name : `Continue with ${name}`;
	const busy = short ? "Connecting..." : `Connecting to ${name}...`;
	return (
		<Button
			aria-label={
				isPending ? `Connecting to ${name}...` : `Continue with ${name}`
			}
			className="w-full"
			data-testid={testId}
			disabled={disabled || isPending}
			onClick={onPress}
			size="xl"
			type="button"
			variant="outline"
		>
			{icon}
			{isPending ? busy : label}
		</Button>
	);
}
