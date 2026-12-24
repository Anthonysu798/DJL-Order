// Who we are, said the same way on every page that says it (schema.org). `sameAs`, an address and a phone wait until they are real.
export function organization(at: (path: string) => string, description: string) {
  return { "@type": "Organization", "@id": at("/#organization"), name: "DJL Order", description, url: at("/"), logo: at("/icons/icon-512.png"), areaServed: { "@type": "City", name: "Toronto", containedInPlace: { "@type": "Country", name: "Canada" } } };
}
export const absolute = (origin: URL | undefined) => (path: string) => (origin ? new URL(path, origin).href : path);
/** The home page's facts: Google takes a site's name from here. */
export function homeFacts(origin: URL | undefined, description: string): object {
  const at = absolute(origin), us = organization(at, description);
  return { "@context": "https://schema.org", "@graph": [us, { "@type": "WebSite", "@id": at("/#website"), name: "DJL Order", url: at("/"), publisher: { "@id": us["@id"] } }] };
}
