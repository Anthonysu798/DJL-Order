// The wordmark: the name, in the narrow cut of the text face. No badge around it.
export function Brand({ name = "DJL Order" }: { readonly name?: string }) {
  return <span className="font-display text-[23px] leading-none font-semibold tracking-[-0.02em] text-ink">{name}</span>;
}
