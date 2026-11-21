import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getPromotion, listDestinations, listPromotions, listSeasons } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { savePromotionAction } from "./actions";

export const metadata: Metadata = { title: "Promotions" };
const BASE = "/admin/master-data/promotions";

export default async function PromotionsPage({ searchParams }: PageProps<"/admin/master-data/promotions">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [promotions, destinations, seasons, editing] = await Promise.all([listPromotions(), listDestinations(), listSeasons(), editId ? getPromotion(editId) : Promise.resolve(null)]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        title="Special offers and promotions"
        description="Discounts the Agent can apply to a quotation (FR-19). A promotion applies when its dates, the group size, the destination and the season all match."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New promotion</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {canWrite && (creating || editing) ? (
        <div className="mb-6">
          <Card title={editing ? `Edit ${editing.name}` : "New promotion"}>
            <ManagedForm
              action={savePromotionAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={BASE}
              values={
                editing
                  ? { name: editing.name, type: editing.type, description: editing.description ?? "", validFrom: editing.validFrom, validTo: editing.validTo, minGroupSize: editing.minGroupSize, destinationId: editing.destinationId, seasonId: editing.seasonId, active: editing.active, value: editing.value ?? "" }
                  : { type: "PERCENTAGE", active: true, validFrom: today }
              }
              fields={[
                { kind: "text", name: "name", label: "Name", required: true },
                {
                  kind: "select",
                  name: "type",
                  label: "Discount type",
                  options: [
                    { value: "PERCENTAGE", label: "Percentage off" },
                    { value: "FIXED_AMOUNT", label: "Fixed amount off (US dollars)" },
                    { value: "COMPLIMENTARY", label: "Complimentary extra (no price change)" },
                  ],
                },
                { kind: "text", name: "description", label: "What the guest receives", hint: "Only for a complimentary extra, for example a free airport welcome", wide: true },
                { kind: "number", name: "value", label: "Value (percent, or US dollars)", hint: editing ? "Leave as it is to keep the current value. A new value takes over from today; the old one is kept. Not needed for a complimentary extra." : "Not needed for a complimentary extra" },
                { kind: "number", name: "minGroupSize", label: "Smallest group", hint: "Blank = any size", inputMode: "numeric" },
                { kind: "date", name: "validFrom", label: "Valid from", required: true },
                { kind: "date", name: "validTo", label: "Valid until", required: true },
                { kind: "select", name: "destinationId", label: "Only for destination", blankLabel: "Any destination", options: destinations.map((d) => ({ value: String(d.id), label: d.name })) },
                { kind: "select", name: "seasonId", label: "Only in season", blankLabel: "Any season", options: seasons.map((s) => ({ value: String(s.id), label: s.name })) },
                { kind: "checkbox", name: "active", label: "Switched on" },
              ]}
            />
          </Card>
        </div>
      ) : null}

      {promotions.length === 0 ? (
        <EmptyState title="No promotions yet" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Promotion</th>
              <th className={TH}>Discount</th>
              <th className={TH}>Valid</th>
              <th className={TH}>Applies to</th>
              <th className={TH}>Status</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {promotions.map((p) => (
              <tr key={p.id} className="hover:bg-page">
                <td className={TD}>
                  <strong>{p.name}</strong> {p.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                </td>
                <td className={TD}>{p.type === "COMPLIMENTARY" ? p.description : p.value === null ? <span className="text-muted">No value set</span> : p.type === "PERCENTAGE" ? `${Number(p.value)}% off` : `$${Number(p.value).toFixed(2)} off`}</td>
                <td className={TD}>
                  {p.validFrom} to {p.validTo}
                </td>
                <td className={TD}>
                  {[p.minGroupSize ? `groups of ${p.minGroupSize}+` : null, p.destination, p.season ? `${p.season} season` : null].filter(Boolean).join(", ") || <span className="text-muted">Everything</span>}
                </td>
                <td className={TD}>
                  {!p.active ? <StatusBadge status="draft" label="Switched off" /> : p.validTo < today ? <StatusBadge status="cancelled" label="Expired" /> : p.validFrom > today ? <StatusBadge status="finalized" label="Not started" /> : <StatusBadge status="confirmed" label="Running" />}
                </td>
                {canWrite ? (
                  <td className={TD}>
                    <Link href={`${BASE}?edit=${p.id}`} className="font-semibold text-link hover:text-link-hover">
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}
