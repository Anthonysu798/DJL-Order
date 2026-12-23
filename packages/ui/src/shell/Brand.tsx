// The wordmark: the name, set in the display face. No badge around it.
export function Brand({ name = "DJL Order" }: { readonly name?: string }) {
  return <span className="font-display text-[22px] leading-none font-semibold tracking-[-0.02em] text-accent">{name}</span>;
}
