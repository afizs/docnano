"use client";

import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

type MarkdownViewProps = {
  source: string;
  className?: string;
};

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(`[^`]+`)|(\[[^\]]+\]\([^)]+\))|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(<sup>[\s\S]*?<\/sup>)|(<sub>[\s\S]*?<\/sub>)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded-sm bg-secondary px-1 py-0.5 font-mono text-[0.86em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      nodes.push(
        <a key={key} href={link?.[2]} className="text-primary underline-offset-2 hover:underline" target="_blank" rel="noreferrer">
          {inline(link?.[1] ?? token, `${key}-label`)}
        </a>,
      );
    } else if (token.startsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {inline(token.slice(2, -2), `${key}-strong`)}
        </strong>,
      );
    } else if (token.startsWith("*")) {
      nodes.push(<em key={key}>{inline(token.slice(1, -1), `${key}-em`)}</em>);
    } else if (token.startsWith("<sup>")) {
      nodes.push(<sup key={key}>{token.replace(/<\/?sup>/g, "")}</sup>);
    } else {
      nodes.push(<sub key={key}>{token.replace(/<\/?sub>/g, "")}</sub>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

export function MarkdownView({ source, className }: MarkdownViewProps) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let block = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (line.trim().startsWith("```")) {
      const fence: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        fence.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push(
        <pre key={block++} className="overflow-x-auto rounded-lg border border-rule bg-code px-4 py-3 font-mono text-[12.5px] text-code-foreground">
          {fence.join("\n")}
        </pre>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const Tag = (`h${level}` as unknown) as "h1";
      const sizes = ["text-[28px]", "text-[22px]", "text-[18px]", "text-[16px]", "text-[15px]", "text-[14px]"];
      blocks.push(
        <Tag key={block++} id={`heading-${block}`} className={cn("mt-6 font-semibold tracking-tight text-foreground first:mt-0", sizes[level - 1])}>
          {inline(heading[2], `h-${block}`)}
        </Tag>,
      );
      index += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push(<hr key={block++} className="my-6 border-rule" />);
      index += 1;
      continue;
    }

    if (line.trim().startsWith(">")) {
      const quote: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) {
        quote.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      blocks.push(
        <blockquote key={block++} className="border-l-2 border-primary/50 pl-4 text-muted-foreground">
          {inline(quote.join(" "), `q-${block}`)}
        </blockquote>,
      );
      continue;
    }

    if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const header = splitRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitRow(lines[index]));
        index += 1;
      }
      blocks.push(
        <div key={block++} className="overflow-x-auto rounded-lg border border-rule">
          <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
            <thead className="bg-secondary/70">
              <tr>
                {header.map((cell, cellIndex) => (
                  <th key={cellIndex} className="border-b border-rule px-3 py-2 font-medium text-foreground">
                    {inline(cell, `th-${block}-${cellIndex}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-rule">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-3 py-2 align-top text-muted-foreground">
                      {inline(cell, `td-${block}-${rowIndex}-${cellIndex}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^\s*(?:[-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (index < lines.length && /^\s*(?:[-*+]|\d+\.)\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""));
        index += 1;
      }
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={block++} className={cn("space-y-1.5 pl-5 text-[14.5px] leading-relaxed text-muted-foreground", ordered ? "list-decimal" : "list-disc")}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{inline(item, `li-${block}-${itemIndex}`)}</li>
          ))}
        </List>,
      );
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !/^(#{1,6}\s+|```|>|\s*(?:[-*+]|\d+\.)\s+)/.test(lines[index]) && !(lines[index].includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1]))) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push(
      <p key={block++} className="text-[15px] leading-7 text-muted-foreground">
        {inline(paragraph.join(" "), `p-${block}`)}
      </p>,
    );
  }

  return <div className={cn("space-y-4", className)}>{blocks}</div>;
}
