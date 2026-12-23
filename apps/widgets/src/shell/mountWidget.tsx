// Entry helper for each widget bundle: connect to the host, render the frame into #root.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useHost } from "../host/index.ts";
import "../theme/widget.css";
import { WidgetFrame, type RenderWidget } from "./WidgetFrame.tsx";

function HostedWidget({ name, render, skeletonRows }: { readonly name: string; readonly render: RenderWidget; readonly skeletonRows: number }) {
  const snapshot = useHost(name);
  return <WidgetFrame snapshot={snapshot} render={render} skeletonRows={skeletonRows} />;
}

export function mountWidget(name: string, render: RenderWidget, skeletonRows = 3): void {
  let container = document.getElementById("root");
  if (!container) {
    container = document.createElement("div");
    container.id = "root";
    document.body.append(container);
  }
  createRoot(container).render(
    <StrictMode>
      <HostedWidget name={name} render={render} skeletonRows={skeletonRows} />
    </StrictMode>,
  );
}
