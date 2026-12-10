import Image from "next/image";

export interface AnatomyPart {
  /** What the part is called, as the app names it. */
  label: string;
  /** What it does, in one sentence. */
  detail: string;
  /** Where its number sits on the picture, in percent from the left. */
  x: number;
  /** Where its number sits on the picture, in percent from the top. */
  y: number;
}

function Marker({ number }: { number: number }) {
  return (
    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-fd-primary font-medium text-[11px] text-fd-primary-foreground tabular-nums leading-none shadow-sm ring-2 ring-fd-card">
      {number}
    </span>
  );
}

/**
 * A real screenshot of a piece of the app with numbered callouts on it and
 * a list of what each number is. One shot per theme, so the picture always
 * matches the page around it.
 */
export function Anatomy({
  alt,
  caption,
  dark,
  height,
  light,
  parts,
  width,
}: {
  alt: string;
  caption?: string;
  dark: string;
  height: number;
  light: string;
  parts: AnatomyPart[];
  width: number;
}) {
  return (
    <figure className="not-prose my-6 rounded-xl bg-fd-card p-5 sm:p-6">
      <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,300px)_1fr] sm:gap-8">
        <div className="relative mx-auto w-full max-w-[300px]">
          <Image
            alt={alt}
            className="h-auto w-full dark:hidden"
            height={height}
            src={light}
            width={width}
          />
          <Image
            alt={alt}
            className="hidden h-auto w-full dark:block"
            height={height}
            src={dark}
            width={width}
          />
          {parts.map((part, index) => (
            <span
              aria-hidden="true"
              className="absolute -translate-x-1/2 -translate-y-1/2"
              key={part.label}
              style={{ left: `${part.x}%`, top: `${part.y}%` }}
            >
              <Marker number={index + 1} />
            </span>
          ))}
        </div>
        <ol className="space-y-3 text-sm leading-6">
          {parts.map((part, index) => (
            <li className="flex gap-3" key={part.label}>
              <span className="pt-0.5">
                <Marker number={index + 1} />
              </span>
              <span>
                <span className="font-medium text-fd-foreground">
                  {part.label}.
                </span>{" "}
                <span className="text-fd-muted-foreground">{part.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      {caption ? (
        <figcaption className="mt-5 text-fd-muted-foreground text-xs">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
