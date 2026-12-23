// Hugeicons stroke-rounded only (DESIGN.md), names resolved against @hugeicons/core-free-icons 4.5.0. Decorative unless
// a label is given; icon-only buttons carry their label on the button instead.
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

export {
  ArrowLeft01Icon as BackIcon, Cancel01Icon as CloseIcon, CustomerSupportIcon as SupportIcon, Delete02Icon as RemoveIcon,
  LinkSquare02Icon as ExternalIcon, MinusSignIcon as MinusIcon, PlusSignIcon as PlusIcon, Refresh01Icon as RefreshIcon,
  Search01Icon as SearchIcon, SquareLock02Icon as LockIcon,
} from "@hugeicons/core-free-icons";

export function Icon({ icon, size = 18 }: { readonly icon: IconSvgElement; readonly size?: number }) {
  return <HugeiconsIcon icon={icon} size={size} color="currentColor" strokeWidth={1.6} aria-hidden={true} focusable="false" />;
}
