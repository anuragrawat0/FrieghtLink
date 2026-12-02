import type { ReactNode } from "react";
import styles from "./presentation.module.css";

const tones: Record<string, string> = {
  APPROVED: styles.positive, ACCEPTED: styles.positive, COMPLETED: styles.positive,
  DELIVERED: styles.positive, PAID: styles.positive, SUCCEEDED: styles.positive,
  OPEN: styles.info, ACTIVE: styles.info, ASSIGNED: styles.info, IN_TRANSIT: styles.info,
  PENDING: styles.warning, ISSUED: styles.warning,
  REJECTED: styles.negative, CANCELLED: styles.negative, FAILED: styles.negative,
};

export function StatusBadge({ status, label, live }: { status: string; label?: string; live?: boolean }) {
  const words = status.toLowerCase().replaceAll("_", " ");
  return <span className={`${styles.badge} ${tones[status] ?? styles.neutral}`} role={live ? "status" : undefined}>
    {label ?? words[0].toUpperCase() + words.slice(1)}
  </span>;
}

export function LocalTime({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>;
}

export function ShortId({ id }: { id: string }) {
  return <span title={id} className={styles.id}>{id.slice(0, 8)}</span>;
}

export function Table({ label, headers, children }: { label: string; headers: string[]; children: ReactNode }) {
  return <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label} className={headers.length > 3 ? "scroll-table" : undefined}>
      <thead><tr>{headers.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}
