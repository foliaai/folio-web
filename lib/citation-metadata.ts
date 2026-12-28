import type { Citation } from "@/lib/chat-types";

/** `file_metadata` / `catalog_metadata` 是文件或目录对象的结构化出处，不是正文证据片段。 */
export function isFileMetadataCitation(citation?: Pick<Citation, "source_type"> | null): boolean {
  return citation?.source_type === "file_metadata";
}

export function isCatalogMetadataCitation(citation?: Pick<Citation, "source_type"> | null): boolean {
  return citation?.source_type === "catalog_metadata";
}

export function isMetadataCitation(citation?: Pick<Citation, "source_type"> | null): boolean {
  return isFileMetadataCitation(citation) || isCatalogMetadataCitation(citation);
}
