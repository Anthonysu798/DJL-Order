// The small drawings in the three ways out: four digits, and two trips across the city.
import { DeliveryIcon, HomeIcon, Icon, ScooterIcon, StoreIcon, type IconGlyph } from "@maple/ui";

const STREETS = { down: [66, 158, 250, 330, 420, 502, 594], across: [34, 98, 170, 232, 292] };
const TRIPS = { drivers: { path: "M158 232V98H330V170H502V98", from: "translate(158 232)", ride: "ra", icon: ScooterIcon }, courier: { path: "M158 98V170H250V232H420V98H502", from: "translate(158 98)", ride: "rb", icon: DeliveryIcon } } as const;

function Stop({ at, icon }: { readonly at: string; readonly icon: IconGlyph }) {
  return <g transform={at}><circle r="25" fill="#fff" /><g transform="translate(-13 -13)" color="#0c0b0a"><Icon icon={icon} size={26} strokeWidth={1.6} /></g></g>;
}

export function Trip({ by }: { readonly by: "drivers" | "courier" }) {
  const { path, from, ride, icon } = TRIPS[by];
  return (
    <svg aria-hidden viewBox="0 0 660 320" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" fill="none">
      <g stroke="#2f2d2b" strokeWidth="2">{STREETS.down.map((x) => <path key={x} d={`M${x} -20V340`} />)}{STREETS.across.map((y) => <path key={y} d={`M-20 ${y}H680`} />)}</g>
      <path d={path} stroke="#5c5a57" strokeWidth="5" strokeLinejoin="round" />
      <path className="road" pathLength="100" d={path} stroke="#ffd02e" strokeWidth="5" strokeLinejoin="round" />
      <Stop at={from} icon={StoreIcon} /><Stop at="translate(502 98)" icon={HomeIcon} />
      <g className={`ride ${ride}`}><circle r="23" fill="#ffd02e" /><g transform="translate(-13 -13)" color="#0c0b0a"><Icon icon={icon} size={26} strokeWidth={1.6} /></g></g>
    </svg>
  );
}

export function Digits() {
  return (
    <span className="absolute inset-0 flex items-center justify-center gap-[clamp(6px,.8cqi,12px)]">
      {["4", "8", "2", "1"].map((d, i) => <span key={d} className="dig grid h-[clamp(72px,8cqi,116px)] w-[clamp(56px,6.4cqi,92px)] place-items-center rounded-[16px] bg-sun font-geist-mono text-[clamp(38px,4.4cqi,64px)] font-semibold text-coal" style={{ animationDelay: `${i * 180}ms` }}>{d}</span>)}
    </span>
  );
}
