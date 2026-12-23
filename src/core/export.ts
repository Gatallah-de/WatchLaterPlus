/** CSV and JSON exports of the data. */

import { toCsv, type CsvColumn } from "./csv";
import { STATUS_LABELS, statusOf, type Item, type State } from "./schema";
import { safeFileName } from "./text";

const titleColumns: CsvColumn<Item>[] = [
  { header: "title", value: (i) => i.title },
  { header: "added", value: (i) => new Date(i.createdAt).toISOString() },
  { header: "source", value: (i) => i.source?.url ?? "" },
  { header: "status", value: (i) => STATUS_LABELS[statusOf(i)] },
  { header: "rating", value: (i) => (i.rating ? String(i.rating) : "") },
  { header: "tags", value: (i) => (i.tags ?? []).join(", ") },
  { header: "notes", value: (i) => i.notes ?? "" },
];

/** One list's items, newest first. */
export function listCsv(state: State, listId: string): string {
  return toCsv(
    state.items.filter((i) => i.listId === listId),
    titleColumns,
  );
}

/** All items with their list's name, grouped in list order, newest first within a list. */
export function allListsCsv(state: State): string {
  const order = new Map(state.lists.map((l, index) => [l.id, index]));
  const names = new Map(state.lists.map((l) => [l.id, l.name]));
  const items = [...state.items].sort(
    (a, b) => (order.get(a.listId) ?? 0) - (order.get(b.listId) ?? 0),
  );
  return toCsv(items, [
    { header: "list", value: (i) => names.get(i.listId) ?? "" },
    ...titleColumns,
  ]);
}

export function backupJson(state: State): string {
  return JSON.stringify(state, null, 2) + "\n";
}

/** `watchlater-plus-backup-2026-12-23.json`, using the local date. */
export function backupFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `watchlater-plus-backup-${day}.json`;
}

export function listCsvFileName(listName: string): string {
  return `${safeFileName(listName, "list")}.csv`;
}
