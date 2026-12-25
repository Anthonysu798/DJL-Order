// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: language. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { lang as source } from "../en-CA/lang.ts";

export const lang = {
  title: "Langue",
  lead: "La langue de ce site et des messages au sujet de vos commandes.",
  draft: "Traduction provisoire",
  name: { enCA: "Anglais (Canada)", frCA: "Français (Canada)", zhHans: "Chinois (simplifié)", zhHant: "Chinois (traditionnel)" },
  currency: "Les prix sont toujours en dollars canadiens, quelle que soit la langue choisie.",
  failed: "La langue n'a pas changé. Vérifiez votre connexion et réessayez.",
  preview: { title: "Aperçu", label: "Aperçu de DJL Order : {language}" },
} as const satisfies CatalogShape<typeof source>;
