export type OfflineAction =
  | { id: string; type: "step"; jobId: string; kind: "on_the_way" | "arrived" | "started" | "finished"; at: string }
  | { id: string; type: "check"; jobId: string; index: number; done: boolean; at: string }
  | { id: string; type: "note"; jobId: string; body: string; at: string };

const KEY = "offline-actions";

export function readQueue(): OfflineAction[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as OfflineAction[];
  } catch {
    return [];
  }
}

export function writeQueue(actions: OfflineAction[]) {
  localStorage.setItem(KEY, JSON.stringify(actions));
}
