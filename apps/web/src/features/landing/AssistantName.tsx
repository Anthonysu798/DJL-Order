import { Icon } from "@maple/ui";
import { MARKS, type Assistant } from "./assistants.ts";

export function AssistantName({ assistant, size }: { readonly assistant: Assistant; readonly size: number }) {
  return <>{MARKS && assistant.icon ? <Icon icon={assistant.icon} size={size} strokeWidth={1.5} className="flex-none" /> : null}<span>{assistant.name}</span></>;
}
