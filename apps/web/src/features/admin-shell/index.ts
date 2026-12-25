// Public surface of the admin-shell feature (/admin frame, specs/09 §1).
export { AdminHeader, AdminShell, useAdminRole } from "./AdminShell.tsx";
export { ConsoleEmpty, type ConsoleArt } from "./ConsoleEmpty.tsx";
export { ConsoleProblem } from "./ConsoleProblem.tsx";
export { FigureStrip, type Figure } from "./FigureStrip.tsx";
export { ADMIN_TIME_ZONE } from "./navigation.ts";
export { SignOutButton } from "./SignOutButton.tsx";
export { waitingFrom } from "./notices.ts";
export { useQuietList } from "./useQuietList.ts";
export { BACKGROUND } from "./useWaiting.ts";
