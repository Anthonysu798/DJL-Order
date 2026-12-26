// Home, Work or Other for a saved address (the design's chips), as one radio group: Tab reaches the chosen chip, the
// arrow keys move the choice. Other opens a field for a name of the person's own, since the API keeps any short text.
"use client";
import { useT, type MessageKey } from "@maple/i18n";
import { Briefcase01Icon, Home01Icon, Icon, Location01Icon, type IconGlyph } from "@maple/ui";
import { useId, useRef, type KeyboardEvent } from "react";
import { KitField } from "../shop-kit/index.ts";
import { LABEL_KINDS, LABEL_MAX, type LabelChoice, type LabelKind } from "./addressLabel.ts";
import "./styles/addresses.css";

export const LABEL_ICON: Readonly<Record<LabelKind, IconGlyph>> = { home: Home01Icon, work: Briefcase01Icon, other: Location01Icon };
const WORD: Readonly<Record<LabelKind, MessageKey>> = { home: "places.label.home", work: "places.label.work", other: "places.label.other" };

interface Props {
  readonly value: LabelChoice;
  readonly onChange: (next: LabelChoice) => void;
  readonly disabled?: boolean;
}

export function LabelPicker({ value, onChange, disabled = false }: Props) {
  const t = useT();
  const titleId = useId();
  const row = useRef<HTMLDivElement>(null);
  const move = (ev: KeyboardEvent<HTMLDivElement>) => {
    const step = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? 1 : ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    ev.preventDefault();
    const at = LABEL_KINDS.indexOf(value.kind);
    const next = LABEL_KINDS[(at + step + LABEL_KINDS.length) % LABEL_KINDS.length];
    if (!next) return;
    onChange({ ...value, kind: next });
    row.current?.querySelector<HTMLElement>(`[data-kind="${next}"]`)?.focus();
  };
  return (
    <>
      <div className="adr-lab">
        <p className="adr-lab-t" id={titleId}>{t("places.label.legend")}</p>
        <div ref={row} className="adr-lab-c" role="radiogroup" aria-labelledby={titleId} onKeyDown={move}>
          {LABEL_KINDS.map((kind) => {
            const on = kind === value.kind;
            return (
              <button key={kind} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-kind={kind} disabled={disabled}
                className={on ? "chip press on" : "chip press"} onClick={() => onChange({ ...value, kind })}>
                <Icon icon={LABEL_ICON[kind]} className="i" />{t(WORD[kind])}
              </button>
            );
          })}
        </div>
      </div>
      {value.kind === "other" ? (
        <KitField className="adr-name" name="label" label={t("places.label.name")} hint={t("places.label.nameHint")} autoComplete="off" maxLength={LABEL_MAX}
          disabled={disabled} value={value.name} onChange={(e) => onChange({ kind: "other", name: e.target.value })} />
      ) : null}
    </>
  );
}
