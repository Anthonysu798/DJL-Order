// Public surface of the option-choice rules (pure functions, no zod, safe for browser bundles).
export {
  activeGroupKeys, chooseOption, groupCount, initialSelection, missingGroups, previewCents, setOptionQuantity, toCartOptions,
  type CartOptionChoice, type ChoiceGroup, type ChoiceItem, type Selection,
} from "./optionSelection.ts";
export { choicesAddAllergens, chosenAllergens, sumAllergens, type AllergenAnswer, type AllergenSum } from "./allergens.ts";
