// Facts about a page in the form search engines and assistants read (schema.org). A data block: it never runs as code. React
// writes a script's text as it is, except that it cannot close the tag early; "<" is escaped on top of that.
export function JsonLd({ data }: { readonly data: object }) {
  return <script type="application/ld+json">{JSON.stringify(data).replaceAll("<", "\\u003c")}</script>;
}
