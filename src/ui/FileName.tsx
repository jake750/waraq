import { fileNameParts } from "./fileNameParts";

/**
 * A file name that reads right in either direction: the name and its extension are isolated from
 * each other, so an Arabic name keeps ".pdf" at its end instead of the dot jumping to the far side
 * ("pdf._إضاعة_الوقت" → "إضاعة_الوقت.pdf").
 */
export default function FileName({ name, className }: { name: string; className?: string }) {
  const { base, ext, rtl } = fileNameParts(name);
  return (
    <span className={className} dir={rtl ? "rtl" : "ltr"}>
      <bdi>{base}</bdi>
      {ext && <bdi dir="ltr">{ext}</bdi>}
    </span>
  );
}
