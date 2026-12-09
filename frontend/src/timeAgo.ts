const UNITS: [number, string][] = [[86400, "d"], [3600, "h"], [60, "min"]];

export function timeAgo(unixSeconds: number, now = Date.now() / 1000) {
  const diff = now - unixSeconds;
  if (diff < 60) return "just now";
  const [size, unit] = UNITS.find(([size]) => diff >= size)!;
  return `${Math.floor(diff / size)} ${unit} ago`;
}

/** How stale something is: fresh within 2 days, ageing within 7, stale beyond. */
export function activityAge(unixSeconds: number, now = Date.now() / 1000): "fresh" | "ageing" | "stale" {
  const days = (now - unixSeconds) / 86400;
  return days <= 2 ? "fresh" : days <= 7 ? "ageing" : "stale";
}
