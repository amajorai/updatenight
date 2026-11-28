import { permanentRedirect } from "next/navigation";

export default function BrandsRedirect() {
	permanentRedirect("/publishers");
}
