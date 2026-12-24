// Text whose "\n" is a line break people see.
import { Fragment } from "react";

export function Lines({ text }: { readonly text: string }) {
  return text.split("\n").map((line, i) => <Fragment key={line}>{i > 0 ? <br /> : null}{line}</Fragment>);
}
