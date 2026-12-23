// public/quick-open.js may be exchanging the link's secret before React runs. When that works the page loads itself again
// and this never settles; when it doesn't, it settles and the page does the exchange itself.
"use client";
declare global { interface Window { mapleOpening?: Promise<void> } }

export const stillOpening = (): Promise<void> => window.mapleOpening ?? Promise.resolve();
