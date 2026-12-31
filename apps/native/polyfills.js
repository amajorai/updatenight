import structuredClone from "@ungap/structured-clone";
import { Platform } from "react-native";

// The engine of the phone app has no toSorted; the shared emoji search uses it.
if (!("toSorted" in Array.prototype)) {
	Object.defineProperty(Array.prototype, "toSorted", {
		configurable: true,
		value(compare) {
			return [...this].sort(compare);
		},
		writable: true,
	});
}

if (Platform.OS !== "web") {
	const setupPolyfills = async () => {
		const { polyfillGlobal } = await import(
			"react-native/Libraries/Utilities/PolyfillFunctions"
		);

		const { TextEncoderStream, TextDecoderStream } = await import(
			"@stardazed/streams-text-encoding"
		);

		if (!("structuredClone" in global)) {
			polyfillGlobal("structuredClone", () => structuredClone);
		}

		polyfillGlobal("TextEncoderStream", () => TextEncoderStream);
		polyfillGlobal("TextDecoderStream", () => TextDecoderStream);
	};

	setupPolyfills();
}
