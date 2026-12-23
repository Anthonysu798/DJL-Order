// "Open in Maps": a plain https link every phone hands to its maps app. Only an address goes in it, never a name, phone,
// note or unit (AGENTS §5), and pages with private links send no Referer.
// https://developers.google.com/maps/documentation/urls/get-started#directions-action
export function directionsLink(address: string): string {
  const q = new URLSearchParams({ api: "1", destination: `${address}, Canada`, dir_action: "navigate" });
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}
