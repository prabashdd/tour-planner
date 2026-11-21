import type { UserView } from "@/modules/identity";
import { StatusBadge } from "./status-badge";

/** The sign-in state of a user in words: pending, deactivated or active (plus a pending company). */
export function UserStatus({ user }: { user: Pick<UserView, "verified" | "active" | "companyVerified" | "companyId"> }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {!user.active ? <StatusBadge status="cancelled" label="Deactivated" /> : null}
      {!user.verified ? <StatusBadge status="review" label="Pending verification" /> : null}
      {user.companyId && user.companyVerified === false ? <StatusBadge status="review" label="Company pending" /> : null}
      {user.active && user.verified && (!user.companyId || user.companyVerified) ? <StatusBadge status="confirmed" label="Active" /> : null}
    </span>
  );
}
