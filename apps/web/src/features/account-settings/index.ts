// Public surface of the account-settings feature: the frame the six settings pages share (07 UX-008, the approved
// Web-Settings boards). A page renders <SettingsFrame current="…"> around its own <section className="wb-sec">; the frame
// draws the page's <main id="main">, the title with the round badge and the menu. Its stylesheet (styles/settings.css)
// also holds the classes a page uses inside: .wb-sec .wb-sh .wb-sh-r .wb-sl .wb-ch .wb-ch2 .wb-cl .wb-foot.
export { SettingsFrame, type SettingsFrameProps } from "./SettingsFrame.tsx";
export { SETTINGS_TABS, type SettingsLink, type SettingsTab } from "./settingsNav.ts";
