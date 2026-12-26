// The six boxes for a texted code, as the design draws them: one real input lies over six drawn boxes, so pasting, the
// keyboard's "code from messages" and a screen reader all meet a single field.
"use client";

interface Props {
  readonly value: string;
  readonly onChange: (digits: string) => void;
  readonly label: string;
  readonly describedBy: string;
  readonly bad: boolean;
  readonly busy: boolean;
}

export function CodeBoxes({ value, onChange, label, describedBy, bad, busy }: Props) {
  const box = (i: number) => <span key={i} className={i === value.length && !busy ? "wb-box cur" : "wb-box"}><b>{value.charAt(i)}</b><i /></span>;
  return (
    <div className={["wb-otp", busy ? "busy" : "", bad ? "bad" : ""].filter(Boolean).join(" ")}>
      <input className="wb-otp-in" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus aria-label={label} aria-describedby={describedBy} aria-invalid={bad ? true : undefined}
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      <div className="wb-otp-b" aria-hidden="true">{[0, 1, 2].map(box)}<span className="wb-dash" />{[3, 4, 5].map(box)}</div>
    </div>
  );
}
