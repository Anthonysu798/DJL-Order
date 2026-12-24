// Drawings on the announcement bar, made for it: Toronto's rooftops, an order typed on a phone, a pan at work, a courier on the road.
// They only move by CSS (styles/news.css) and are decoration, hidden from screen readers.

/** One 720-wide stretch of rooftops, with the tower and the dome. Six in a row, so the slow drift never shows an end. */
function City({ x }: { readonly x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x="0" y="30" width="34" height="26" /><rect x="38" y="20" width="22" height="36" /><path d="M64 56V26l14-8v38z" /><rect x="84" y="34" width="30" height="22" />
      <path d="M140 56l3-34h-4c-3 0-4-2-4-4h6l1-3h2L145 0l1 15h2l1 3h6c0 2-1 4-4 4h-4l3 34z" /><path d="M164 56c0-13 12-21 28-21s28 8 28 21z" />
      <rect x="228" y="24" width="20" height="32" /><rect x="252" y="14" width="24" height="42" /><rect x="280" y="30" width="40" height="26" />
      <path d="M330 56V38l12-10 12 10v18zM358 56V38l12-10 12 10v18zM386 56V38l12-10 12 10v18z" /><rect x="420" y="22" width="26" height="34" />
      <path d="M452 56V16h10V8h4v8h10v40z" /><rect x="482" y="32" width="34" height="24" /><path d="M526 56V40l11-9 11 9v16zM552 56V40l11-9 11 9v16z" />
      <rect x="586" y="18" width="22" height="38" /><rect x="612" y="28" width="36" height="28" /><path d="M656 56V24l18-8v40z" /><rect x="680" y="34" width="34" height="22" />
    </g>
  );
}

function Chat() {
  return (
    <svg className="ab-chat" viewBox="0 0 128 56" width="128" height="56" aria-hidden>
      <g transform="rotate(-7 26 34)">
        <rect x="12" y="8" width="29" height="58" rx="6" fill="#0c0b0a" />
        <rect x="15" y="12" width="23" height="54" rx="3.5" fill="#fff" />
        <rect x="18" y="17" width="13" height="4" rx="2" fill="#d6d3cf" />
        <rect className="ab-l1" x="22" y="25" width="13" height="4" rx="2" fill="#0c0b0a" />
        <rect className="ab-l2" x="18" y="33" width="16" height="4" rx="2" fill="#d6d3cf" />
      </g>
      <g className="ab-bub">
        <path d="M60 7h46a10 10 0 0 1 10 10v13a10 10 0 0 1-10 10H62l-11 7 2-10a10 10 0 0 1-3-7V17A10 10 0 0 1 60 7z" fill="#fff" stroke="#0c0b0a" strokeWidth="2" strokeLinejoin="round" />
        <g className="ab-dots" fill="#0c0b0a">
          <circle cx="72" cy="24" r="3" />
          <circle cx="83" cy="24" r="3" />
          <circle cx="94" cy="24" r="3" />
        </g>
        <g className="ab-cup" stroke="#0c0b0a" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
          <path d="M86 15l3-7" fill="none" />
          <path d="M75 16h16l-2.4 19h-11.2z" fill="#f0c9a0" />
          <path d="M73.5 15.5h19" fill="none" />
          <g fill="#0c0b0a" stroke="none">
            <circle cx="80" cy="31.5" r="1.5" />
            <circle cx="83.5" cy="32" r="1.5" />
            <circle cx="87" cy="31.5" r="1.5" />
            <circle cx="82" cy="28.5" r="1.5" />
            <circle cx="85.5" cy="28.5" r="1.5" />
          </g>
        </g>
      </g>
    </svg>
  );
}

function Pan() {
  return (
    <svg className="ab-pan" viewBox="0 0 120 56" width="120" height="56" aria-hidden>
      <g fill="none" stroke="#0c0b0a" strokeWidth="2" strokeLinecap="round">
        <path className="ab-st a" d="M30 16c-4-4 4-7 0-12" />
        <path className="ab-st b" d="M44 13c-4-4 4-6 0-11" />
      </g>
      <g className="ab-bit a">
        <circle cx="34" cy="30" r="4" fill="#ee5a45" stroke="#0c0b0a" strokeWidth="1.8" />
      </g>
      <g className="ab-bit b">
        <rect x="42" y="26" width="7" height="7" rx="1.5" fill="#fff" stroke="#0c0b0a" strokeWidth="1.8" />
      </g>
      <g className="ab-bit c">
        <path d="M54 33c0-5 3-8 8-8 0 5-3 8-8 8z" fill="#0c0b0a" />
      </g>
      <g className="ab-wok">
        <path d="M20 32h52c-2 10-11 14-26 14s-24-4-26-14z" fill="#0c0b0a" />
        <path d="M71 34l30-9" stroke="#0c0b0a" strokeWidth="5" strokeLinecap="round" fill="none" />
        <path d="M28 36c2 4 6 6 11 6.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      </g>
      <g className="ab-fire" fill="#ee5a45">
        <path d="M33 56c-3-4 1-5 1-8 3 2 5 5 3 8z" />
        <path d="M44 56c-4-4 1-6 1-9 4 3 6 6 3 9z" />
        <path d="M56 56c-3-4 1-5 1-8 3 2 5 5 3 8z" />
      </g>
    </svg>
  );
}

function Courier() {
  return (
    <svg className="ab-ride" viewBox="0 0 76 48" width="76" height="48" aria-hidden>
      <g className="ab-wind" stroke="#0c0b0a" strokeWidth="2" strokeLinecap="round">
        <path d="M0 22h7M3 30h5" />
      </g>
      <g transform="translate(20 40)">
        <g className="ab-wh">
          <circle r="6.5" fill="#fff" stroke="#0c0b0a" strokeWidth="3" />
          <path d="M-5 0H5M0-5V5" stroke="#0c0b0a" strokeWidth="1.4" />
        </g>
      </g>
      <g transform="translate(60 40)">
        <g className="ab-wh">
          <circle r="6.5" fill="#fff" stroke="#0c0b0a" strokeWidth="3" />
          <path d="M-5 0H5M0-5V5" stroke="#0c0b0a" strokeWidth="1.4" />
        </g>
      </g>
      <g className="ab-hop">
        <path d="M11 35c0-8 6-12 15-12h11c1 6 3 9 7 9h4l4-16h4.5l1 4 3.5 14c-5-3-10 0-10 5H28c0-6-11-8-17-4z" fill="#0c0b0a" />
        <path d="M50 15h8" stroke="#0c0b0a" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="10" y="7" width="18" height="15" rx="2.5" fill="#fff" stroke="#0c0b0a" strokeWidth="2" />
        <path d="M14.5 14.5h9c-.5 3-2 4-4.5 4s-4-1-4.5-4z" fill="#0c0b0a" />
        <path d="M34 24l9 1 1 8" stroke="#0c0b0a" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M34 23l4-10" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
        <path d="M38 13l6 5 8-2" stroke="#0c0b0a" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M34 7a6 6 0 0 1 12 0v1H34z" fill="#0c0b0a" />
        <path d="M41 9h5c0 3-2 4-4 4" fill="#fff" stroke="#0c0b0a" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export function NewsArt() {
  return (
    <div className="ab-art" aria-hidden>
      <svg className="ab-city" width="4320" height="56" viewBox="0 0 4320 56" fill="#f3bb0a">{[0, 1, 2, 3, 4, 5].map((k) => <City key={k} x={720 * k} />)}</svg>
      <div className="ab-road" />
      <div className="ab-trip"><Courier /></div>
      <Chat />
      <Pan />
    </div>
  );
}
