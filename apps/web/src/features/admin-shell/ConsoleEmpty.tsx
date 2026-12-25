// A console page or list with nothing in it: one of the three drawn objects, what is missing, and what to do next.
import Image from "next/image";
import type { ReactNode } from "react";

export type ConsoleArt = "ticket" | "food" | "canada";

export function ConsoleEmpty({ art, title, body, action }: { readonly art: ConsoleArt; readonly title: ReactNode; readonly body?: ReactNode; readonly action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <Image src={`/console/${art}.webp`} alt="" width={120} height={120} className="size-30 mix-blend-multiply" />
      <div className="mt-2 font-display text-[19px] leading-6 font-medium text-balance text-ink">{title}</div>
      {body ? <p className="mt-1 max-w-[46ch] text-sm text-ink-subtle">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
