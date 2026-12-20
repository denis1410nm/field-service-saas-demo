"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { sharePosition, stopSharing } from "@/app/(app)/map/actions";

/** Technician opts in; the position is sent at most once a minute. */
export function ShareLocation() {
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);

  const clear = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  };
  useEffect(() => clear, []);

  function toggle() {
    setError("");
    if (sharing) {
      clear();
      setSharing(false);
      void stopSharing();
      return;
    }
    if (!navigator.geolocation) return setError("This device cannot share its location.");
    lastSent.current = 0;
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        if (Date.now() - lastSent.current < 60_000) return;
        lastSent.current = Date.now();
        void sharePosition(p.coords.latitude, p.coords.longitude);
      },
      () => {
        clear();
        setSharing(false);
        setError("Location permission was refused.");
      },
    );
    setSharing(true);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={sharing}
        className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium ${
          sharing ? "border-transparent bg-brand text-white" : "border-neutral-300"
        }`}
      >
        <LocateFixed className="h-4 w-4" aria-hidden />
        {sharing ? "Sharing your location" : "Share location with office"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
