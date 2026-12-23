// Public surface of the translate module.
export { formatMessage, type LiteralTransform, type MessageVars } from "./format.ts";
export { compileMessage, messageProblem, messageVariables } from "./compile.ts";
export { PSEUDO_CLOSE, PSEUDO_OPEN, pseudoText } from "./pseudo.ts";
export { createTranslator, flattenCatalog, type CatalogShape, type FlatMessages, type Leaves, type Translate, type TranslatorOptions } from "./translator.ts";
