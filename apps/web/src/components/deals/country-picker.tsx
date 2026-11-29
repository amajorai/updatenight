"use client";

import { WORLDWIDE } from "@updatenight/types/deals";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { countryName, orderCountries } from "@/src/lib/deals";

/**
 * Country select: every country, Worldwide only, then Singapore, Malaysia,
 * the rest of Southeast Asia, the United States, the United Kingdom and
 * every other known country by name.
 */
export function CountryPicker({
	extraCountries,
	id,
	onChange,
	value,
}: {
	/** Countries of the campaign and the loaded deals, for the tail of the list. */
	extraCountries: readonly string[];
	id: string;
	onChange: (country: string | undefined) => void;
	value: string | undefined;
}) {
	const countries = orderCountries([
		...extraCountries,
		...(value && value !== WORLDWIDE ? [value] : []),
	]);
	return (
		<NativeSelect
			id={id}
			onChange={(event) => onChange(event.target.value || undefined)}
			size="sm"
			value={value ?? ""}
		>
			<NativeSelectOption value="">All countries</NativeSelectOption>
			<NativeSelectOption value={WORLDWIDE}>Worldwide only</NativeSelectOption>
			{countries.map((code) => (
				<NativeSelectOption key={code} value={code}>
					{countryName(code)}
				</NativeSelectOption>
			))}
		</NativeSelect>
	);
}
