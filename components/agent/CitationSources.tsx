"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, Globe2, Library } from "lucide-react";
import { FileIcon } from "@/components/ui/FileIcon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { WebSource } from "@/lib/agent-chat-types";
import type { Citation } from "@/lib/chat-types";
import { isCatalogMetadataCitation } from "@/lib/citation-metadata";
import { openFilePreview } from "@/lib/file-preview";
import { cn } from "@/lib/utils";

interface CitationSourcesProps {
  citations?: Citation[] | null;
  webSources?: WebSource[];
  libraryNames: ReadonlyMap<string, string>;
}

type SourceInfo = { key: string; title: string; origin: string };
type DocumentSource = SourceInfo & { kind: "document"; fileId?: string | null };
type Source = DocumentSource | (SourceInfo & { kind: "web"; url: string });

// 域名首字母代替外站 favicon，打开历史消息不向搜索结果中的站点发请求。
const siteColors = [
  "text-sky-700", "text-teal-700", "text-amber-800", "text-indigo-700", "text-rose-700",
];

const SourceIcon = ({ source }: { source: Source }) => {
  if (source.kind === "document") return <FileIcon name={source.title} className="h-[18px] w-[18px]" />;
  const color = source.origin.charCodeAt(0) % siteColors.length;
  return (
    <span className={cn("text-sm font-semibold uppercase leading-none", siteColors[color])}>
      {source.origin[0]}
    </span>
  );
};

const SourceGroup = ({ sources }: { sources: Source[] }) => {
  const [open, setOpen] = useState(false);
  const web = sources[0].kind === "web";
  const label = web ? "网页搜索" : "知识库";
  const Icon = web ? Globe2 : Library;
  const link = (source: Source, compact: boolean) => {
    const className = compact
      ? "group/source relative flex h-full w-6 shrink-0 cursor-pointer items-center justify-center hover:z-10 focus-visible:z-10 focus-visible:outline-primary-deep max-sm:[&:nth-child(n+4)]:hidden"
      : "flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-gray-50 focus-visible:outline-primary-deep";
    const content = (
      <>
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none grid h-6 w-6 shrink-0 place-items-center",
            compact && [
              "motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out",
              "motion-safe:group-hover/source:-translate-y-0.5 motion-safe:group-hover/source:scale-[1.18]",
              "motion-safe:group-focus-visible/source:-translate-y-0.5 motion-safe:group-focus-visible/source:scale-[1.18]",
            ],
          )}
        >
          <SourceIcon source={source} />
        </span>
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-all text-[13px] font-medium leading-5" title={source.title}>{source.title}</span>
              <span className="block truncate text-xs text-muted-subtle">{source.origin}</span>
            </span>
            {web && <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted-faint" />}
          </>
        )}
      </>
    );
    const ariaLabel = `${source.title} · ${source.origin}`;
    if (source.kind === "web") {
      return (
        <a
          key={source.key}
          className={className}
          aria-label={ariaLabel}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setOpen(false)}
        >
          {content}
        </a>
      );
    }
    const fileId = source.fileId;
    return (
      <button
        key={source.key}
        type="button"
        aria-label={ariaLabel}
        aria-disabled={!fileId}
        className={cn(className, !fileId && "cursor-default text-muted")}
        onClick={() => {
          if (!fileId) return;
          setOpen(false);
          openFilePreview({ fileId, kbName: source.origin });
        }}
      >
        {content}
      </button>
    );
  };

  return (
    <div className="inline-flex h-9 items-center text-muted sm:h-8">
      <div className="isolate flex h-full items-center -space-x-1.5">
        {sources.slice(0, 4).map((source) => (
          <Tooltip key={source.key}>
            <TooltipTrigger asChild>{link(source, true)}</TooltipTrigger>
            <TooltipContent className="rounded-xl shadow-lg">
              <div className="break-all font-medium">{source.title}</div>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-white/75">
                <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span className="truncate">{source.origin}</span>
              </div>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`查看${label}来源，共 ${sources.length} 项`}
            className="group flex h-full cursor-pointer items-center gap-1 whitespace-nowrap pl-1.5 text-xs hover:text-primary-deep focus-visible:outline-primary-deep data-[state=open]:text-primary-deep sm:gap-1.5"
          >
            {label}
            <span aria-hidden="true" className="h-0.5 w-0.5 rounded-full bg-muted-faint" />
            <span className="tabular-nums">{sources.length}</span>
            <ChevronDown aria-hidden="true" className="h-3 w-3 text-muted-subtle motion-safe:transition-transform group-data-[state=open]:rotate-180" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={`${label}来源`}
          align="start"
          collisionPadding={{ top: 12, left: 12, right: 12, bottom: 72 }}
          className="z-[90] w-[min(21rem,calc(100vw-1.5rem))] border-0 p-1.5"
        >
          <div className="mx-2 flex items-center gap-1.5 px-0.5 py-2.5 text-xs font-medium text-muted">
            <Icon aria-hidden="true" className="h-3.5 w-3.5" />
            {label}
            <span className="ml-auto font-normal tabular-nums text-muted-subtle">{sources.length} {web ? "个网页" : "份文档"}</span>
          </div>
          <div className="max-h-[min(19rem,calc(var(--radix-popover-content-available-height)-3rem))] overflow-y-auto overscroll-contain">
            {sources.map((source) => link(source, false))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};

export const CitationSources = ({ citations, webSources, libraryNames }: CitationSourcesProps) => {
  const docs = new Map<string, DocumentSource>();
  for (const doc of citations ?? []) {
    if (isCatalogMetadataCitation(doc)) continue;
    const id = doc.document_id || doc.file_id || doc.file_name;
    if (!id || (!doc.file_name && !doc.file_id)) continue;
    const kb = doc.knowledge_base_id ?? "";
    const key = JSON.stringify([kb, id]);
    const previous = docs.get(key);
    if (previous?.fileId) continue;
    docs.set(key, {
      kind: "document", key, title: doc.file_name || previous?.title || "未命名文档",
      origin: libraryNames.get(kb) ?? "知识库", fileId: doc.file_id,
    });
  }
  const pages = new Map<string, Source>();
  for (const page of webSources ?? []) {
    let url: URL;
    try {
      url = new URL(page.url);
    } catch {
      continue;
    }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) continue;
    const key = url.href.split("#")[0];
    if (pages.has(key)) continue;
    const origin = url.hostname.replace(/^www\./, "");
    pages.set(key, { kind: "web", key, origin, title: page.title || origin, url: url.href });
  }
  if (!docs.size && !pages.size) return null;

  return (
    <TooltipProvider delayDuration={180}>
      <div role="group" aria-label="参考来源" className="not-prose mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        {docs.size > 0 && <SourceGroup sources={Array.from(docs.values())} />}
        {pages.size > 0 && <SourceGroup sources={Array.from(pages.values())} />}
      </div>
    </TooltipProvider>
  );
};
