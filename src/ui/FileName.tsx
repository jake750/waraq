import { fileNameParts } from "./fileNameParts";

/**
 * A file name that reads right in either direction: the name and its extension are isolated, so
 * neither the name's own punctuation nor the surrounding text moves the extension, and the dot
 * always sits between the name and its extension.
 */
export default function FileName({ name, className }: { name: string; className?: string }) {
  const { base, ext, rtl } = fileNameParts(name);
  return (
    <span className={className} dir={rtl ? "rtl" : "ltr"}>
      <bdi>{base}</bdi>
      {/* In the name's own direction, so the dot sits against the name: "كتاب" + ".pdf" reads pdf.كتاب. */}
      {ext && <bdi dir={rtl ? "rtl" : "ltr"}>{ext}</bdi>}
    </span>
  );
}
