const PALETTE = ["#6CA6E8", "#B38BE0", "#5FBF8F", "#E8A33D", "#E87C8C", "#5FC4C4"];
const KEY = "dima2.projectColors";

// Colours are handed out in order of first sight so no two projects share one
// until the palette is exhausted; assignments persist so they never change.
let assigned: Record<string, number> | null = null;

function load(): Record<string, number> {
  if (assigned) return assigned;
  try {
    assigned = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    assigned = {};
  }
  return assigned!;
}

function colorAt(i: number) {
  if (i < PALETTE.length) return PALETTE[i];
  // Beyond the palette: spread hues by the golden angle so they stay distinct.
  const hue = Math.round((i * 137.508) % 360);
  return `hsl(${hue} 60% ${i % 2 ? 62 : 55}%)`;
}

export function projectColor(name: string) {
  const map = load();
  if (!(name in map)) {
    const used = new Set(Object.values(map));
    let i = 0;
    while (used.has(i)) i++;
    map[name] = i;
    try {
      localStorage.setItem(KEY, JSON.stringify(map));
    } catch {
      /* ignore */
    }
  }
  return colorAt(map[name]);
}
