import { PERMISSIONS, type Permission } from "@/modules/identity";

export type NavIcon =
  | "dashboard" | "map" | "package" | "file" | "chart" | "info" | "users" | "building" | "settings" | "database" | "mail" | "bell";

export type NavItem = {
  label: string;
  href: string;
  icon: NavIcon;
  /** Shown when the user holds at least one of these (Head Office holds all). Empty = everyone. */
  anyOf: readonly Permission[];
  /** Only in the local environment. */
  localOnly?: boolean;
};

/** Sidebar order follows the old front end (dashboard mock-up). */
export const MAIN_NAV: readonly NavItem[] = [
  { label: "Dashboard", href: "/", icon: "dashboard", anyOf: [] },
  { label: "Plan Tour", href: "/plan-tour", icon: "map", anyOf: [PERMISSIONS.QUOTATION_CREATE] },
  { label: "My Packages", href: "/packages", icon: "package", anyOf: [PERMISSIONS.PACKAGES_MANAGE] },
  {
    label: "Quotations",
    href: "/quotations",
    icon: "file",
    anyOf: [PERMISSIONS.QUOTATION_CREATE, PERMISSIONS.QUOTATION_VIEW_TEAM, PERMISSIONS.QUOTATION_VIEW_ALL, PERMISSIONS.QUOTATION_REVIEW],
  },
  { label: "Reports", href: "/reports", icon: "chart", anyOf: [PERMISSIONS.REPORTS_VIEW] },
  { label: "Info", href: "/info", icon: "info", anyOf: [PERMISSIONS.INFO_VIEW] },
];

export const ADMIN_NAV: readonly NavItem[] = [
  { label: "Users", href: "/admin/users", icon: "users", anyOf: [PERMISSIONS.USERS_MANAGE] },
  { label: "Companies", href: "/admin/companies", icon: "building", anyOf: [PERMISSIONS.COMPANIES_MANAGE] },
  { label: "City tours", href: "/admin/city-tours", icon: "map", anyOf: [PERMISSIONS.CITY_TOURS_MANAGE] },
  { label: "Master data", href: "/admin/master-data", icon: "database", anyOf: [PERMISSIONS.MASTERDATA_READ] },
  { label: "Settings", href: "/admin/settings", icon: "settings", anyOf: [PERMISSIONS.SETTINGS_MANAGE] },
  { label: "Review policy", href: "/admin/review-policy", icon: "file", anyOf: [PERMISSIONS.SETTINGS_MANAGE] },
  { label: "Notification log", href: "/admin/notification-log", icon: "bell", anyOf: [PERMISSIONS.SETTINGS_MANAGE] },
  { label: "Dev mailbox", href: "/admin/dev-mailbox", icon: "mail", anyOf: [PERMISSIONS.SETTINGS_MANAGE], localOnly: true },
];

export function visibleNav(items: readonly NavItem[], permissions: readonly Permission[], isLocal: boolean): NavItem[] {
  return items.filter(
    (item) => (!item.localOnly || isLocal) && (item.anyOf.length === 0 || item.anyOf.some((p) => permissions.includes(p))),
  );
}
