// The top of the dish sheet: the dish's photo, or a quiet band with a fork and spoon when the restaurant gave none (most
// have none at first). The name is right under it, so the photo itself says nothing to a screen reader.
import { Icon, SpoonAndForkIcon } from "@maple/ui";
import { ShopPhoto, shopPhotoSrc } from "../shop-photo/index.ts";

export function DishPhoto({ src }: { readonly src: string | null }) {
  if (!shopPhotoSrc(src)) {
    return <div className="dish-ph none" aria-hidden="true"><span className="dish-ph-mark"><Icon icon={SpoonAndForkIcon} size={24} /></span></div>;
  }
  return (
    <div className="dish-ph">
      <ShopPhoto src={src} alt="" width={960} height={600} sizes="(max-width: 760px) 100vw, 480px" className="dish-img" />
    </div>
  );
}
