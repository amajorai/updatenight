"use client";

import type { MapCountry } from "@updatenight/types/map-places";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { useEffect, useState } from "react";
import { FieldLabel } from "../portfolio-project-fields";

/**
 * The world map part of the profile form: its own switch, off until the
 * owner turns it on, and the country or city they pick from a list. The list
 * only loads once the switch is on. The form sends `onMap` and `mapPlace`.
 */
export function MapPlaceField({
	defaultOn,
	defaultPlace,
}: {
	defaultOn: boolean;
	defaultPlace: string;
}) {
	const [on, setOn] = useState(defaultOn);
	const [place, setPlace] = useState(defaultPlace);
	const [countries, setCountries] = useState<readonly MapCountry[]>([]);
	const [failed, setFailed] = useState(false);
	const loaded = countries.length > 0;

	useEffect(() => {
		if (!on || loaded) {
			return;
		}
		let current = true;
		setFailed(false);
		import("@updatenight/types/map-places")
			.then((list) => {
				if (current) {
					setCountries(list.MAP_COUNTRIES);
				}
			})
			.catch(() => {
				if (current) {
					setFailed(true);
				}
			});
		return () => {
			current = false;
		};
	}, [on, loaded]);

	// A city's id starts with its country's: "jp-osaka" is in "jp".
	const country = countries.find(({ id }) => id === place.split("-")[0]);

	return (
		<div className="space-y-4 rounded-2xl bg-input/50 p-4">
			<label className="flex items-start gap-2.5 text-[13px]">
				<input
					checked={on}
					className="mt-0.5 size-4 accent-foreground"
					name="onMap"
					onChange={(event) => setOn(event.target.checked)}
					type="checkbox"
				/>
				<span>
					<span className="block font-medium">Show me on the world map</span>
					<span className="mt-1 block text-foreground/60">
						Anyone can see your name at the country or city you pick here. We
						never use your device's location. The map only has public profiles,
						so hiding yours turns this off.
					</span>
				</span>
			</label>
			<input name="mapPlace" type="hidden" value={on ? place : ""} />
			{on && loaded && (
				<div className="grid gap-4 sm:grid-cols-2">
					<div>
						<FieldLabel htmlFor="profile-map-country">Country</FieldLabel>
						<NativeSelect
							className="w-full"
							id="profile-map-country"
							onChange={(event) => setPlace(event.target.value)}
							required
							value={country?.id ?? ""}
						>
							<NativeSelectOption value="">Pick a country</NativeSelectOption>
							{countries.map(({ id, name }) => (
								<NativeSelectOption key={id} value={id}>
									{name}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</div>
					{country && country.cities.length > 0 && (
						<div>
							<FieldLabel htmlFor="profile-map-city">
								City (optional)
							</FieldLabel>
							<NativeSelect
								className="w-full"
								id="profile-map-city"
								onChange={(event) => setPlace(event.target.value)}
								value={place}
							>
								<NativeSelectOption value={country.id}>
									Only the country
								</NativeSelectOption>
								{country.cities.map(({ id, name }) => (
									<NativeSelectOption key={id} value={id}>
										{name}
									</NativeSelectOption>
								))}
							</NativeSelect>
						</div>
					)}
				</div>
			)}
			{on && !loaded && (
				<p className="text-[13px] text-foreground/60" role="status">
					{failed
						? "The list of places did not load. Turn this off and on to try again."
						: "Loading places..."}
				</p>
			)}
		</div>
	);
}
