// Public surface of the assistant module (09 §9a).
export { AssistantError, type AssistantErrorKind, type AssistantReply, type AssistantRequest, type AssistantTurnInput, type OpsAssistant } from "./types.ts";
export { claudeAssistant, type ClaudeAssistantConfig } from "./claudeAssistant.ts";
export { practiceAssistant } from "./practiceAssistant.ts";
