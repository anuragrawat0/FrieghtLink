// Pickers work in the viewer's own time zone. The API only ever sees UTC ISO timestamps.

/** "2026-12-28" and "08:00", either of them empty until it is chosen. */
export type LocalDateTime = { date: string; time: string };

const two = (value: number) => String(value).padStart(2, "0");

export function dayKey(date: Date) {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function dayFromKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function toLocal(iso?: string): LocalDateTime {
  if (!iso) return { date: "", time: "" };
  const date = new Date(iso);
  return { date: dayKey(date), time: `${two(date.getHours())}:${two(date.getMinutes())}` };
}

export function toIso({ date, time }: LocalDateTime) {
  return new Date(`${date}T${time}:00`).toISOString();
}

export function formatDay(key: string) {
  return dayFromKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export const halfHours = Array.from({ length: 48 }, (_, index) => `${two(Math.floor(index / 2))}:${index % 2 ? "30" : "00"}`);
