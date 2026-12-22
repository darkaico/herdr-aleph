// A layout shaped like Herdr's main one: sidebar, tabs + work area + status bar.
export const mainLayout = () => ({
  id: "root",
  type: "row",
  children: [
    {
      id: "sidebar",
      type: "column",
      size: { px: 268 },
      children: [
        { id: "brand", type: "block", size: { px: 46 }, content: { mod: "workspace-chrome" } },
        { id: "spaces", type: "block", size: { weight: 1 }, content: { mod: "spaces" } },
        { id: "sidebar-footer", type: "block", size: { px: 69 }, content: { mod: "workspace-chrome", props: { footer: true } } },
      ],
    },
    {
      id: "work",
      type: "column",
      children: [
        { id: "tabs", type: "block", size: { px: 42 }, content: { mod: "tabs" } },
        { id: "main", type: "block", content: { tab: "main" } },
        { id: "status", type: "block", size: { px: 28 }, content: { mod: "workspace-status" } },
      ],
    },
  ],
});
