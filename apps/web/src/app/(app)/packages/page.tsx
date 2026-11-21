import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getDestinationNames } from "@/modules/masterdata/server";
import { TRIP_TYPE_LABEL, type TripType } from "@/modules/quotation";
import { listPackages } from "@/modules/quotation/server";
import { applyPackageAction, deletePackageAction } from "./actions";

export const metadata: Metadata = { title: "My Packages" };

/** FR-15: completed trip plans kept as starting points for new quotations. */
export default async function PackagesPage() {
  const user = await requirePagePermission(PERMISSIONS.PACKAGES_MANAGE);
  const packages = await listPackages(user);
  const names = await getDestinationNames(packages.flatMap((p) => p.destinationIds));
  const canStart = hasPermission(user, PERMISSIONS.QUOTATION_CREATE);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title="My Packages" description="A completed trip plan, saved as a starting point for a new quotation for a different client. Save one from a finished quotation, with its Save as a package card." />
      {packages.length === 0 ? (
        <EmptyState title="No packages yet">
          Open a completed quotation and choose <strong>Save as a package</strong>. Then start the next quotation from here.{" "}
          <Link href="/quotations" className="font-semibold text-link hover:text-link-hover">
            Go to Quotations
          </Link>
        </EmptyState>
      ) : (
        <ul className="grid max-w-5xl gap-4 lg:grid-cols-2">
          {packages.map((p) => (
            <li key={p.id}>
              <Card title={p.name} description={p.description || undefined}>
                <dl className="mb-4 flex flex-col gap-1 text-sm">
                  <div>
                    <dt className="inline font-semibold text-ink-2">Route: </dt>
                    <dd className="inline">{p.destinationIds.map((id) => names.get(id) ?? "?").join(" → ") || "Not set"}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-ink-2">Length: </dt>
                    <dd className="inline">
                      {p.nights !== null ? `${p.nights} nights` : "Not set"} · {TRIP_TYPE_LABEL[p.tripType as TripType]}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-ink-2">Planned for: </dt>
                    <dd className="inline">
                      {p.guests.adults} adult{p.guests.adults === 1 ? "" : "s"}
                      {p.guests.kids ? `, ${p.guests.kids} child${p.guests.kids === 1 ? "" : "ren"}` : ""}
                      {p.guests.infants ? `, ${p.guests.infants} infant${p.guests.infants === 1 ? "" : "s"}` : ""} (change it for the new client)
                    </dd>
                  </div>
                  <div className="text-xs text-muted">
                    {p.shared ? "Shared with everyone" : "Private"} · {p.mine ? "yours" : `by ${p.ownerName}`}
                  </div>
                </dl>
                {canStart ? (
                  <ActionForm action={applyPackageAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <input type="hidden" name="packageId" value={p.id} />
                    <div className="sm:w-52">
                      <TextField label="Trip starts on" name="startDate" type="date" required min={today} id={`start-${p.id}`} />
                    </div>
                    <SubmitButton pendingLabel="Starting…">Use this package</SubmitButton>
                  </ActionForm>
                ) : null}
                {p.mine || user.role === "ADMIN" ? (
                  <details className="mt-4">
                    <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">Remove this package</summary>
                    <ActionForm action={deletePackageAction} className="mt-3 flex flex-col gap-2">
                      <input type="hidden" name="packageId" value={p.id} />
                      <p className="text-sm text-muted">Quotations already made from it are not affected.</p>
                      <div>
                        <SubmitButton variant="secondary">Remove it</SubmitButton>
                      </div>
                    </ActionForm>
                  </details>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
