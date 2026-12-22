// Writes mods/herdr-aleph/arcs/arc-<pct>.svg: the sensor gauges' ring, filled to
// every 5%. svg() can't draw a ring on the fly, so the views pick the nearest file.
// White strokes: svg() treats the file as a mask and tints it with text_color.
import { mkdirSync, writeFileSync } from "node:fs";

const dir = new URL("../mods/herdr-aleph/arcs/", import.meta.url);
mkdirSync(dir, { recursive: true });
const C = 24, R = 19, W = 3.5;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="#fff" stroke-width="${W}" stroke-linecap="round">${body}</svg>\n`;

writeFileSync(new URL("track.svg", dir), svg(`<circle cx="${C}" cy="${C}" r="${R}"/>`));
for (let pct = 0; pct <= 100; pct += 5) {
  let body = "";
  if (pct === 100) body = `<circle cx="${C}" cy="${C}" r="${R}"/>`;
  else if (pct > 0) {
    const a = (pct / 100) * 2 * Math.PI; // clockwise from the top
    const x = (C + R * Math.sin(a)).toFixed(3);
    const y = (C - R * Math.cos(a)).toFixed(3);
    body = `<path d="M ${C} ${C - R} A ${R} ${R} 0 ${pct > 50 ? 1 : 0} 1 ${x} ${y}"/>`;
  }
  writeFileSync(new URL(`arc-${pct}.svg`, dir), svg(body));
}
