"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export type MapStop = { id: string; lat: number; lng: number; order: number; color: string; title: string; detail: string };
export type MapWorker = { id: string; lat: number; lng: number; color: string; name: string; seen: string };

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function LiveMap({ stops, workers }: { stops: MapStop[]; workers: MapWorker[] }) {
  const el = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(timer);
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    let map: import("leaflet").Map | null = null;
    // Leaflet touches window on import, so it is loaded in the browser only.
    void import("leaflet").then(({ default: L }) => {
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      const points: [number, number][] = [];
      const pin = (html: string, size: number) =>
        L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
      for (const s of stops) {
        points.push([s.lat, s.lng]);
        L.marker([s.lat, s.lng], {
          icon: pin(
            `<div style="background:${s.color};width:28px;height:28px;border-radius:9999px;border:3px solid white;color:white;font:600 12px/22px system-ui;text-align:center;box-shadow:0 1px 4px #0006">${s.order}</div>`,
            28,
          ),
        })
          .bindPopup(`<b>${escape(s.title)}</b><br>${escape(s.detail)}`)
          .addTo(map);
      }
      for (const w of workers) {
        points.push([w.lat, w.lng]);
        L.marker([w.lat, w.lng], {
          zIndexOffset: 1000,
          icon: pin(
            `<div style="background:white;width:34px;height:34px;border-radius:9999px;border:4px solid ${w.color};font-size:16px;line-height:26px;text-align:center;box-shadow:0 1px 6px #0008">🚚</div>`,
            34,
          ),
        })
          .bindPopup(`<b>${escape(w.name)}</b><br>${escape(w.seen)}`)
          .addTo(map);
      }
      if (points.length) map.fitBounds(points, { padding: [40, 40], maxZoom: 13 });
      else map.setView([39.5, -98.35], 4);
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [stops, workers]);

  return <div ref={el} role="region" aria-label="Map" className="isolate h-[26rem] w-full rounded-xl border border-neutral-200" />;
}
