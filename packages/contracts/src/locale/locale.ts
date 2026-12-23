// The one list of supported locales (07 §8, M8). i18n catalogs, MCP inputs, auth bodies and the DB CHECK (migration 0022)
// follow it; a test in @maple/i18n fails if a catalog is missing for any code here.
import { z } from "zod";
import { LOCALE_CODES } from "./codes.ts";

export const LocaleCode = z.enum(LOCALE_CODES);
