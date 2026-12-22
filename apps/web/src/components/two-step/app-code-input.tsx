"use client";

import {
	InputOTP,
	InputOTPGroup,
	InputOTPSlot,
} from "@updatenight/ui/components/input-otp";

/** How many digits an authenticator app shows. */
export const APP_CODE_LENGTH = 6;

const SLOTS = Array.from({ length: APP_CODE_LENGTH }, (_, index) => index);
const DIGITS_ONLY = "^\\d+$";
const NOT_DIGITS = /\D/g;

/** The six boxes for the code of an authenticator app. */
export function AppCodeInput({
	id,
	invalid,
	onChange,
	onComplete,
	value,
}: {
	id: string;
	invalid?: boolean;
	onChange: (code: string) => void;
	/** Called with the code as soon as the last digit is in. */
	onComplete: (code: string) => void;
	value: string;
}) {
	return (
		<InputOTP
			aria-invalid={invalid}
			autoComplete="one-time-code"
			id={id}
			inputMode="numeric"
			maxLength={APP_CODE_LENGTH}
			onChange={onChange}
			onComplete={onComplete}
			// Apps show the code as "123 456".
			pasteTransformer={(text) => text.replace(NOT_DIGITS, "")}
			pattern={DIGITS_ONLY}
			value={value}
		>
			<InputOTPGroup>
				{SLOTS.map((index) => (
					<InputOTPSlot
						aria-invalid={invalid}
						className="size-11 text-base"
						index={index}
						key={index}
					/>
				))}
			</InputOTPGroup>
		</InputOTP>
	);
}
