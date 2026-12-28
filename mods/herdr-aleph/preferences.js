export const SECTIONS = ["Codex", "Claude", "Toolkit", "Temperature", "Memory", "Battery", "Wi-Fi"];
export const METRICS = [...SECTIONS.filter(key => key !== "Toolkit"), "Active agents"];
export const DENSITIES = ["Compact", "Balanced", "Comfortable"];
export const DEFAULT_BAR = METRICS.slice(0, 4);

export function preferences(saved) {
  const order = Array.isArray(saved?.order) ? saved.order.filter(key => SECTIONS.includes(key)) : [];
  return {
    order: [...new Set([...order, ...SECTIONS])],
    hidden: SECTIONS.filter(key => Array.isArray(saved?.hidden) && saved.hidden.includes(key)),
    bar: Array.isArray(saved?.bar) ? METRICS.filter(key => saved.bar.includes(key)) : DEFAULT_BAR,
    density: DENSITIES.includes(saved?.density) ? saved.density : "Balanced",
    privacy: saved?.privacy === true,
  };
}

export function visibleSections(prefs) {
  return prefs.order.filter(key => !prefs.hidden.includes(key));
}

// A single System heading can only fold consecutive cards.
export function systemGroup(keys) {
  const group = keys.filter(key => ["Temperature", "Memory", "Battery", "Wi-Fi"].includes(key));
  return group.length && keys.indexOf(group.at(-1)) - keys.indexOf(group[0]) === group.length - 1 ? group : [];
}
