import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@updatenight/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

const inputVariants = cva(
	"w-full min-w-0 rounded-3xl border border-transparent bg-input/50 px-3 outline-none transition-[color,box-shadow,background-color] file:inline-flex file:border-0 file:bg-transparent file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
	{
		variants: {
			inputSize: {
				default: "h-9 py-1 text-base pointer-coarse:h-11 file:h-7 file:text-sm",
				lg: "h-11 py-1.5 text-base file:h-8 file:text-sm",
				xl: "h-14 py-2 text-base file:h-10 file:text-base",
			},
		},
		defaultVariants: {
			inputSize: "default",
		},
	}
);

function Input({
	className,
	type,
	inputSize,
	...props
}: React.ComponentProps<"input"> & VariantProps<typeof inputVariants>) {
	return (
		<InputPrimitive
			className={cn(inputVariants({ inputSize }), className)}
			data-slot="input"
			type={type}
			{...props}
		/>
	);
}

export { Input, inputVariants };
