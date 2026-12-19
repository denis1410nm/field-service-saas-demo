// Plain Google Maps links: no API key, they open the maps app on a phone.
const enc = encodeURIComponent;

export function searchUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${enc(address)}`;
}

/** Driving directions through all addresses in order (first is the origin). */
export function routeUrl(addresses: string[]) {
  if (addresses.length === 0) return null;
  if (addresses.length === 1) return searchUrl(addresses[0]);
  const origin = addresses[0];
  const destination = addresses[addresses.length - 1];
  const waypoints = addresses.slice(1, -1);
  return (
    `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${enc(origin)}` +
    `&destination=${enc(destination)}` +
    (waypoints.length ? `&waypoints=${enc(waypoints.join("|"))}` : "")
  );
}
