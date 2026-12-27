"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Crossfade, Waiting } from "./crossfade";
import { ListTable, type Column } from "./list-table";
import { EmptyState, errorMessage, ListSkeleton, Pager, RetryPanel } from "./page";
import { Notice } from "./presentation";
import type { PagedList as List } from "./use-live-refresh";

/** The rows, empty text and pager all come from `list.shown`, so they always describe the same filter and page. */
export function PagedList<T extends { id: string }, F extends string>({ list, label, unit, columns, opens, all, empty, onError }: {
  list: List<T, F>; label: string; unit: string; columns: Column<T>[];
  /** Rows lead somewhere, so each one ends in a chevron. */
  opens?: boolean;
  /** The filter that hides nothing. */
  all: F;
  /** Shown when there is nothing in the whole list. */
  empty: ReactNode;
  /** Replaces the usual message for an error that trying again cannot fix. */
  onError?: (error: unknown) => ReactNode;
}) {
  const { shown, error, blocked, pending, retry, retrying, select, goTo } = list;
  // The list that is on screen without any rows. If that same list gets some, they are new.
  const emptyList = useRef<string>(undefined);
  useEffect(() => { emptyList.current = shown?.value.rows.length === 0 ? shown.key : undefined; }, [shown]);
  const special = error !== undefined && onError?.(error);
  if (special) return special;
  if (blocked) return <RetryPanel title={`The ${unit} did not load`} message={errorMessage(error, "Check your connection and try again.")} retry={retry} retrying={retrying} />;
  if (!shown) return <ListSkeleton />;

  const { query: { filter, offset }, value: { rows, hasMore } } = shown;
  return <>
    {error !== undefined && <Notice className="mb-4" retry={retry}>{errorMessage(error, `Could not update the ${unit}.`)}</Notice>}
    <Waiting on={pending}>
      <Crossfade id={shown.key} className="panel overflow-hidden">
        {rows.length ? <ListTable label={label} columns={columns} rows={rows} opens={opens} wasEmpty={emptyList.current === shown.key} />
          : offset > 0 ? <EmptyState title="Nothing on this page" action={<Button variant="outline" onClick={() => goTo(0)}>First page</Button>}>The {unit} are on an earlier page.</EmptyState>
          : filter !== all ? <EmptyState title={`No ${unit} with this status`} action={<Button variant="outline" onClick={() => select(all)}>Show all</Button>}>The rest are under another status.</EmptyState>
          : empty}
      </Crossfade>
      <Pager unit={unit} offset={offset} count={rows.length} hasMore={hasMore} onChange={goTo} />
    </Waiting>
  </>;
}
