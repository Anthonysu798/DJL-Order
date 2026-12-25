// A change went through: one green message in the corner that names it ("Store approved"). It leaves by itself.
import { toast } from "@maple/ui";

export function sayDone(title: string): void {
  toast({ tone: "success", title });
}
