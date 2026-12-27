import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "../../lib/utils";
import { enter } from "./motion";

export type Column<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  /** A column width on wide screens, such as "w-[28%]". */
  className?: string;
  align?: "right";
  /** In a narrow panel each row stacks. The first column is the title, and one more can sit beside it. */
  beside?: boolean;
};

const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Row<T>({ row, columns, version, opens, onScreen }: {
  row: T; columns: Column<T>[]; version: string; opens?: boolean;
  /** Whether the table was already there when this row came. */
  onScreen: RefObject<boolean>;
}) {
  const element = useRef<HTMLTableRowElement>(null);
  const seen = useRef(version);
  const paired = columns.some(({ beside }) => beside);
  // A row that joins later fades in, once. The rows that a table opens with do not.
  useLayoutEffect(() => {
    if (!onScreen.current || prefersStill()) return;
    const fade = element.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: enter.duration * 1_000, easing: "ease-out" });
    return () => fade?.cancel();
  }, [onScreen]);
  // Rows never move on a background refetch. One whose content changed tints and clears.
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    if (prefersStill()) return;
    element.current?.animate([{ backgroundColor: "var(--cobalt-soft)" }, { backgroundColor: "transparent" }], { duration: 1_200, easing: "ease-out" });
  }, [version]);

  return <tr ref={element} role="row"
    className="group/row relative border-line-soft transition-colors duration-150 not-last:border-b hover:bg-raised @max-4xl:flex @max-4xl:flex-wrap @max-4xl:gap-x-4 @max-4xl:gap-y-1 @max-4xl:px-6 @max-4xl:py-4 @xl:@max-4xl:gap-x-8">
    {columns.map(({ header, cell, align, beside }, index) => {
      const first = index === 0;
      const Cell = first ? "th" : "td";
      return <Cell key={header} role={first ? "rowheader" : "cell"} scope={first ? "row" : undefined} data-label={header}
        className={cn("min-w-0 text-left align-middle font-normal [overflow-wrap:anywhere] @4xl:px-6 @4xl:py-4.5", align === "right" && "@4xl:text-right @4xl:tabular-nums",
          first ? paired ? "@max-4xl:flex-[1_1_45%] @xl:@max-4xl:basis-[70%]" : "@max-4xl:basis-full" : beside ? "@max-4xl:order-1 @max-4xl:shrink-0"
            : "@max-4xl:order-2 @max-4xl:flex @max-4xl:basis-full @max-4xl:justify-between @max-4xl:gap-4 @max-4xl:text-sm @max-4xl:before:shrink-0 @max-4xl:before:text-ink-muted @max-4xl:before:content-[attr(data-label)] @xl:@max-4xl:basis-auto @xl:@max-4xl:justify-start @xl:@max-4xl:gap-2")}>
        {cell(row)}
      </Cell>;
    })}
    {opens && <td aria-hidden="true" className="pr-5 @max-4xl:hidden">
      <ChevronRight className="size-4 text-marker transition-[translate,color] duration-150 ease-out group-hover/row:translate-x-0.5 group-hover/row:text-ink-soft" />
    </td>}
  </tr>;
}

export function ListTable<T extends { id: string }>({ label, columns, rows, opens, wasEmpty = false }: {
  label: string; columns: Column<T>[]; rows: T[];
  /** The list was on screen without any rows, so even the first ones are new. */
  wasEmpty?: boolean;
  /** Rows lead somewhere, so each one ends in a chevron. */
  opens?: boolean;
}) {
  const onScreen = useRef(wasEmpty);
  // The effects of the first rows run before this one, so only later rows find it true.
  useLayoutEffect(() => {
    const before = onScreen.current;
    onScreen.current = true;
    return () => { onScreen.current = before; };
  }, []);

  return <div className="@container"><table role="table" aria-label={label} className="w-full border-collapse @max-4xl:block">
    <thead role="rowgroup" className="@max-4xl:sr-only">
      <tr role="row" className="border-b">{columns.map(({ header, className, align }) => <th key={header} role="columnheader" scope="col"
        className={cn("px-6 py-3.25 text-left text-xs font-medium text-ink-muted", align === "right" && "text-right", className)}>{header}</th>)}{opens && <th aria-hidden="true" className="w-9" />}</tr>
    </thead>
    <tbody role="rowgroup" className="@max-4xl:block">
      {rows.map((row) => <Row key={row.id} row={row} columns={columns} version={JSON.stringify(row)} opens={opens} onScreen={onScreen} />)}
    </tbody>
  </table></div>;
}

/** The title of a row. If it leads somewhere, its link covers the whole row. */
export function RowTitle({ href, title, detail }: { href?: string; title: ReactNode; detail?: ReactNode }) {
  return <>
    {href ? <Link href={href} className="font-medium outline-offset-[-2px] after:absolute after:inset-0 group-hover/row:text-cobalt-deep">{title}</Link>
      : <span className="font-medium">{title}</span>}
    {detail && <span className="mt-0.5 line-clamp-1 text-sm text-ink-muted">{detail}</span>}
  </>;
}
