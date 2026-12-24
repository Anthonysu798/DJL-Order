// The assistants the page names. `tried`: we have placed full test orders through it. Marks are Hugeicons' one-colour drawings;
// OpenAI asks for its name rather than its logo in promotion (openai.com/brand), so MARKS switches them all off at once.
import { ChatGptIcon, ClaudeIcon, CopilotIcon, GoogleGeminiIcon, MistralIcon, VisualStudioCodeIcon, type IconGlyph } from "@maple/ui";

export const MARKS = true;
export interface Assistant { readonly name: string; readonly icon?: IconGlyph; readonly tried?: boolean }
export const ASSISTANTS: readonly Assistant[] = [
  { name: "Claude", icon: ClaudeIcon, tried: true }, { name: "ChatGPT", icon: ChatGptIcon }, { name: "Codex", icon: ChatGptIcon }, { name: "Gemini CLI", icon: GoogleGeminiIcon },
  { name: "Cursor" }, { name: "VS Code", icon: VisualStudioCodeIcon }, { name: "Copilot Studio", icon: CopilotIcon }, { name: "Le Chat", icon: MistralIcon },
];
