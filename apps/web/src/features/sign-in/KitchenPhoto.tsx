// The picture beside the sign-in form: a real kitchen during service. CC0, served by us (docs/PHOTOS.md). Decorative.
import pass800 from "./photos/pass-800.webp";
import pass1400 from "./photos/pass-1400.webp";
import pass2200 from "./photos/pass-2200.webp";

const FILES = [pass800, pass1400, pass2200];
// The panel is cut from a 5:4 picture, so beside the form its height decides how many pixels are needed.
const SIZES = "(min-width: 768px) max(62vw, 125vh), 100vw";

export function KitchenPhoto({ className = "" }: { readonly className?: string }) {
  return (
    <div aria-hidden className={`relative overflow-hidden bg-[#2b211b] ${className}`}>
      {/* The cook stays in view when the panel is narrower than the picture. */}
      <img src={pass1400.src} width={pass1400.width} height={pass1400.height} sizes={SIZES} srcSet={FILES.map((p) => `${p.src} ${p.width}w`).join(", ")}
        alt="" fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover object-[28%_30%]" />
    </div>
  );
}
