export type Point = { lat: number; lng: number };

/** Great circle distance in kilometres. */
export function distanceKm(a: Point, b: Point) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Visits stops by always driving to the closest one left. */
export function orderByNearest<T extends Point>(start: Point, stops: T[]) {
  const left = [...stops];
  const ordered: T[] = [];
  let at: Point = start;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) {
      if (distanceKm(at, left[i]) < distanceKm(at, left[best])) best = i;
    }
    const [next] = left.splice(best, 1);
    ordered.push(next);
    at = next;
  }
  return ordered;
}

export function routeKm(start: Point, stops: Point[]) {
  let total = 0;
  let at = start;
  for (const s of stops) {
    total += distanceKm(at, s);
    at = s;
  }
  return total;
}

const QUARTER = 15 * 60_000;

/**
 * New start times for stops in driving order: the first keeps the day's
 * earliest time, each next one follows the previous job plus driving
 * (40 km/h and 10 minutes to park), rounded up to a quarter hour.
 */
export function planTimes(firstStart: number, stops: (Point & { minutes: number })[]) {
  let time = firstStart;
  return stops.map((stop, i) => {
    if (i > 0) {
      const prev = stops[i - 1];
      const travel = (distanceKm(prev, stop) / 40) * 3_600_000 + 10 * 60_000;
      time = Math.ceil((time + prev.minutes * 60_000 + travel) / QUARTER) * QUARTER;
    }
    return time;
  });
}
