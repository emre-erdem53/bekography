import { toDateInputValue } from "@/lib/date-only";

export type SchedulableItem = {
  shootDate: string | Date;
  startTime?: string | null;
  departureTime?: string | null;
  readyTime?: string | null;
};

/** Tarih + başlangıç saati; boş alanlar sona düşer. */
export function scheduleSortKey(item: SchedulableItem): string {
  const date = item.shootDate ? toDateInputValue(item.shootDate) : "9999-99-99";
  const time =
    item.startTime || item.departureTime || item.readyTime || "99:99";
  return `${date} ${time}`;
}

export function sortBySchedule<T extends SchedulableItem>(items: T[]): T[] {
  return items
    .map((item) => ({ item, key: scheduleSortKey(item) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(({ item }) => item);
}
