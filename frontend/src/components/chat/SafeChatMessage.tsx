"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { isSafeChatHref } from "@/lib/chatContext";

type MessageTone = "user" | "assistant";

interface SafeChatMessageProps {
  content: string;
  tone?: MessageTone;
  onNavigate?: () => void;
}

type BlockNode =
  | { type: "paragraph"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] };

const INLINE_TOKEN_PATTERN =
  /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(\*\*([^*\n]+(?:\*(?!\*)[^*\n]*)*)\*\*)|(https:\/\/[^\s<>"]+)/g;

const UNORDERED_ITEM_PATTERN = /^[-*]\s+(.*)$/;
const ORDERED_ITEM_PATTERN = /^\d+\.\s+(.*)$/;

function splitTrailingPunctuation(rawUrl: string): {
  url: string;
  trailing: string;
} {
  let url = rawUrl;
  let trailing = "";

  while (url.length > 0) {
    const lastChar = url[url.length - 1];
    if (/[.,;:!?]/.test(lastChar)) {
      trailing = lastChar + trailing;
      url = url.slice(0, -1);
      continue;
    }
    if (lastChar === ")") {
      const openCount = (url.match(/\(/g) ?? []).length;
      const closeCount = (url.match(/\)/g) ?? []).length;
      if (closeCount > openCount) {
        trailing = lastChar + trailing;
        url = url.slice(0, -1);
        continue;
      }
    }
    if (lastChar === "]") {
      const openCount = (url.match(/\[/g) ?? []).length;
      const closeCount = (url.match(/\]/g) ?? []).length;
      if (closeCount > openCount) {
        trailing = lastChar + trailing;
        url = url.slice(0, -1);
        continue;
      }
    }
    break;
  }

  return { url, trailing };
}

function parseBlocks(content: string): BlockNode[] {
  const normalized = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const blocks: BlockNode[] = [];

  let paragraphLines: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", lines: paragraphLines });
      paragraphLines = [];
    }
  };

  const flushList = () => {
    if (listType && listItems.length > 0) {
      blocks.push({ type: listType, items: listItems });
    }
    listType = null;
    listItems = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    const ulMatch = UNORDERED_ITEM_PATTERN.exec(trimmed);
    if (ulMatch) {
      flushParagraph();
      if (listType !== "ul") {
        flushList();
        listType = "ul";
      }
      listItems.push(ulMatch[1]);
      continue;
    }

    const olMatch = ORDERED_ITEM_PATTERN.exec(trimmed);
    if (olMatch) {
      flushParagraph();
      if (listType !== "ol") {
        flushList();
        listType = "ol";
      }
      listItems.push(olMatch[1]);
      continue;
    }

    flushList();
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  flushList();

  return blocks;
}

function renderSafeLink(
  href: string,
  label: string,
  key: string,
  tone: MessageTone,
  onNavigate?: () => void,
): ReactNode {
  if (!isSafeChatHref(href)) {
    return <Fragment key={key}>{label}</Fragment>;
  }

  const trimmedHref = href.trim();
  const linkClassName =
    tone === "user"
      ? "font-semibold text-current underline underline-offset-2 break-all"
      : "font-medium text-primary underline decoration-primary/50 underline-offset-2 transition-colors hover:decoration-primary break-all";

  if (trimmedHref.startsWith("/")) {
    return (
      <Link
        key={key}
        href={trimmedHref}
        onClick={onNavigate}
        className={linkClassName}
      >
        {label}
      </Link>
    );
  }

  return (
    <a
      key={key}
      href={trimmedHref}
      target="_blank"
      rel="noopener noreferrer"
      className={linkClassName}
    >
      {label}
    </a>
  );
}

function renderInline(
  text: string,
  tone: MessageTone,
  keyPrefix: string,
  depth = 0,
  onNavigate?: () => void,
): ReactNode[] {
  if (!text) return [];
  if (depth > 2) return [text];

  const nodes: ReactNode[] = [];
  const regex = new RegExp(INLINE_TOKEN_PATTERN.source, "g");
  let lastIndex = 0;
  let tokenIndex = 0;
  let match: RegExpExecArray | null = regex.exec(text);

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const tokenKey = `${keyPrefix}-${tokenIndex++}`;

    if (match[1]) {
      const codeText = match[1].slice(1, -1);
      const codeClassName =
        tone === "user"
          ? "rounded bg-black/15 px-1.5 py-0.5 font-mono text-[0.88em] text-current break-all"
          : "rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[0.88em] text-foreground break-all";
      nodes.push(
        <code key={tokenKey} className={codeClassName}>
          {codeText}
        </code>,
      );
    } else if (match[2] && match[3] && match[4]) {
      nodes.push(
        renderSafeLink(match[4], match[3], tokenKey, tone, onNavigate),
      );
    } else if (match[5] && match[6]) {
      nodes.push(
        <strong key={tokenKey} className="font-semibold">
          {renderInline(match[6], tone, tokenKey, depth + 1, onNavigate)}
        </strong>,
      );
    } else if (match[7]) {
      const { url, trailing } = splitTrailingPunctuation(match[7]);
      nodes.push(renderSafeLink(url, url, tokenKey, tone, onNavigate));
      if (trailing) {
        nodes.push(trailing);
      }
    }

    lastIndex = match.index + match[0].length;
    match = regex.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function SafeChatMessage({
  content,
  tone = "assistant",
  onNavigate,
}: SafeChatMessageProps) {
  const blocks = parseBlocks(content);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2 text-[13.5px] leading-relaxed break-words">
      {blocks.map((block, blockIndex) => {
        const blockKey = `b-${blockIndex}`;

        if (block.type === "ul") {
          return (
            <ul
              key={blockKey}
              className="list-disc space-y-1 pl-4 marker:text-muted-foreground"
            >
              {block.items.map((item, itemIndex) => (
                <li key={`${blockKey}-i-${itemIndex}`} className="pl-0.5">
                  {renderInline(
                    item,
                    tone,
                    `${blockKey}-i-${itemIndex}`,
                    0,
                    onNavigate,
                  )}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol
              key={blockKey}
              className="list-decimal space-y-1 pl-4 marker:text-muted-foreground"
            >
              {block.items.map((item, itemIndex) => (
                <li key={`${blockKey}-i-${itemIndex}`} className="pl-0.5">
                  {renderInline(
                    item,
                    tone,
                    `${blockKey}-i-${itemIndex}`,
                    0,
                    onNavigate,
                  )}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={blockKey} className="whitespace-pre-wrap">
            {block.lines.map((line, lineIndex) => (
              <Fragment key={`${blockKey}-l-${lineIndex}`}>
                {lineIndex > 0 ? <br /> : null}
                {renderInline(
                  line,
                  tone,
                  `${blockKey}-l-${lineIndex}`,
                  0,
                  onNavigate,
                )}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
