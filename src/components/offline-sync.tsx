"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { syncOffline } from "@/app/(app)/jobs/offline-actions";
import { readQueue, writeQueue, type OfflineAction } from "@/lib/offline-queue";

/**
 * For technicians. Saves their job pages for offline use, holds step,
 * checklist and note changes made without signal, and sends them later.
 */
export function OfflineSync() {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    let busy = false;

    async function flush() {
      setOnline(navigator.onLine);
      const queue = readQueue();
      setPending(queue.length);
      if (busy || !navigator.onLine || queue.length === 0) return;
      busy = true;
      try {
        const done = new Set(await syncOffline(queue));
        const left = readQueue().filter((a) => !done.has(a.id));
        writeQueue(left);
        setPending(left.length);
        router.refresh();
      } catch {
        // Still no connection: keep everything for the next try.
      } finally {
        busy = false;
      }
    }

    // Runs before React sees the submit, only while there is no connection.
    function capture(event: SubmitEvent) {
      const form = event.target as HTMLFormElement;
      const type = form.dataset.offline;
      if (navigator.onLine || !type) return;
      event.preventDefault();
      event.stopPropagation();
      const data = new FormData(form);
      const base = { id: crypto.randomUUID(), jobId: String(data.get("jobId")), at: new Date().toISOString() };
      const button = form.querySelector("button");
      let action: OfflineAction;
      if (type === "step") {
        const kind = data.get("kind") as "on_the_way" | "arrived" | "started" | "finished";
        action = { ...base, type: "step", kind };
        // Move the big button on to the next step.
        const steps = JSON.parse(form.dataset.steps ?? "[]") as [string, string][];
        const next = steps[steps.findIndex(([k]) => k === kind) + 1];
        const input = form.elements.namedItem("kind") as HTMLInputElement;
        if (next && button) {
          input.value = next[0];
          button.textContent = next[1];
        } else if (button) {
          button.textContent = "Saved on this phone";
          button.disabled = true;
        }
      } else if (type === "check") {
        const done = data.get("done") === "true";
        action = { ...base, type: "check", index: Number(data.get("index")), done };
        (form.elements.namedItem("done") as HTMLInputElement).value = String(!done);
        button?.classList.toggle("line-through", done);
      } else {
        const body = String(data.get("body") ?? "").trim();
        if (!body) return;
        action = { ...base, type: "note", body };
        form.reset();
      }
      const queue = [...readQueue(), action];
      writeQueue(queue);
      setPending(queue.length);
      setOnline(false);
    }

    void flush();
    window.addEventListener("online", flush);
    window.addEventListener("offline", flush);
    window.addEventListener("submit", capture, true);
    const timer = setInterval(flush, 30_000);
    return () => {
      window.removeEventListener("online", flush);
      window.removeEventListener("offline", flush);
      window.removeEventListener("submit", capture, true);
      clearInterval(timer);
    };
  }, [router]);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    void navigator.serviceWorker.register("/sw.js").then(async () => {
      const registration = await navigator.serviceWorker.ready;
      // Unfinished jobs first: those are the ones needed without signal.
      const links = [
        ...document.querySelectorAll<HTMLAnchorElement>("a[data-open]"),
        ...document.querySelectorAll<HTMLAnchorElement>('a[href^="/jobs/"]'),
      ].map((a) => a.pathname);
      const urls = [...new Set(["/jobs", location.pathname, ...links])].filter((p) => p.startsWith("/jobs"));
      registration.active?.postMessage({ type: "save", urls: urls.slice(0, 30) });
    });
  }, []);

  if (online && pending === 0) return null;
  return (
    <p role="status" className="rounded-lg bg-amber-100 px-4 py-2 text-sm text-amber-900">
      {online ? "Sending saved changes…" : "No connection. You can keep working."}
      {pending > 0 && ` ${pending} ${pending === 1 ? "change" : "changes"} saved on this phone.`}
    </p>
  );
}
