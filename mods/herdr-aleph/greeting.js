// Pure helpers: no Herdr imports, so they're easy to test.

export function partOfDay(date) {
  const h = date.getHours();
  if (h < 5) return "night";
  if (h < 12) return "morning";
  if (h < 18) return "afternoon";
  return "evening";
}

export function greeting(date, name) {
  const part = partOfDay(date);
  const to = name ? `, ${name}` : "";
  return part === "night" ? `Working late${to}?` : `Good ${part}${to}.`;
}

// Herdr's engine ignores toLocaleTimeString's options, so format by hand.
export function clock(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
