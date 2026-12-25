import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "../../lib/utils";

export type Column<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  /** A column width on wide screens, such as "w-[28%]". */
  className?: string;
  align?: "right";
  /** In a narrow panel each row stacks. The first column is the title, and one more can sit beside it. */
  beside?: boolean;
};

function Row<T>({ row, columns, version }: { row: T; columns: Column<T>[]; version: string }) {
  const element = useRef<HTMLTableRowElement>(null);
  const seen = useRef(version);
  const paired = columns.some(({ beside }) => beside);
  // Rows never move on a background refetch. One whose content changed tints and clears.
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.current?.animate([{ backgroundColor: "var(--cobalt-soft)" }, { backgroundColor: "transparent" }], { duration: 1_200, easing: "ease-out" });
  }, [version]);

  return <tr ref={element} role="row"
    className="relative border-line-soft not-last:border-b hover:bg-raised @max-4xl:flex @max-4xl:flex-wrap @max-4xl:gap-x-4 @max-4xl:gap-y-1 @max-4xl:px-5 @max-4xl:py-4 @xl:@max-4xl:gap-x-8 @xl:@max-4xl:px-6">
    {columns.map(({ header, cell, align, beside }, index) => {
      const first = index === 0;
      const Cell = first ? "th" : "td";
      return <Cell key={header} role={first ? "rowheader" : "cell"} scope={first ? "row" : undefined} data-label={header}
        className={cn("min-w-0 text-left align-middle font-normal [overflow-wrap:anywhere] @4xl:px-6 @4xl:py-3.75", align === "right" && "@4xl:text-right @4xl:tabular-nums",
          first ? paired ? "@max-4xl:flex-[1_1_45%] @xl:@max-4xl:basis-[70%]" : "@max-4xl:basis-full" : beside ? "@max-4xl:order-1 @max-4xl:shrink-0"
            : "@max-4xl:order-2 @max-4xl:flex @max-4xl:basis-full @max-4xl:justify-between @max-4xl:gap-4 @max-4xl:text-sm @max-4xl:before:shrink-0 @max-4xl:before:text-ink-muted @max-4xl:before:content-[attr(data-label)] @xl:@max-4xl:basis-auto @xl:@max-4xl:justify-start @xl:@max-4xl:gap-2")}>
        {cell(row)}
      </Cell>;
    })}
  </tr>;
}

export function ListTable<T extends { id: string }>({ label, columns, rows }: { label: string; columns: Column<T>[]; rows: T[] }) {
  return <div className="@container"><table role="table" aria-label={label} className="w-full border-collapse @max-4xl:block">
    <thead role="rowgroup" className="@max-4xl:sr-only">
      <tr role="row" className="border-b">{columns.map(({ header, className, align }) => <th key={header} role="columnheader" scope="col"
        className={cn("px-6 py-3 text-left text-xs font-medium text-ink-muted", align === "right" && "text-right", className)}>{header}</th>)}</tr>
    </thead>
    <tbody role="rowgroup" className="@max-4xl:block">
      {rows.map((row) => <Row key={row.id} row={row} columns={columns} version={JSON.stringify(row)} />)}
    </tbody>
  </table></div>;
}

/** The title of a row. Its link covers the whole row. */
export function RowTitle({ href, title, detail }: { href: string; title: ReactNode; detail?: ReactNode }) {
  return <>
    <Link href={href} className="font-medium outline-offset-[-2px] after:absolute after:inset-0">{title}</Link>
    {detail && <span className="line-clamp-1 text-sm text-ink-muted">{detail}</span>}
  </>;
}
