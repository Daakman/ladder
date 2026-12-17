export const VIEWS = [
  { id: "dashboard", label: "Dashboard", short: "Dashboard" },
  { id: "ships", label: "Ships", short: "Ships" },
  { id: "ccus", label: "CCUs", short: "CCUs" },
  { id: "builder", label: "Create CCU Chains", short: "Chains" },
  { id: "saved", label: "Saved Chains", short: "Saved" },
] as const;

export type ViewId = (typeof VIEWS)[number]["id"];
