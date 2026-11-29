import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Card, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import type { GuideCost, GuideTypeCode } from "@/modules/masterdata/server";
import { saveGuideCostAction } from "./actions";

const BASE = "/admin/master-data/guides";
const CHOICE: Record<GuideTypeCode, string> = { DRIVER: "Driver", CHAUFFEUR: "Chauffeur Guide", NATIONAL: "Driver + National Guide" };
const PERSON: Record<GuideTypeCode, string> = { DRIVER: "Driver", CHAUFFEUR: "Chauffeur Guide", NATIONAL: "National Guide" };
const rupees = (c: number) => `Rs ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** The Guide Costs block (ADR 0052): what the guide choice of each tour costs, in rupees. The amounts and the "only where the hotel gives no room" rule can be changed; the scheme's rows are fixed. */
export function GuideCostsCard({ items, canWrite, editing }: { items: GuideCost[]; canWrite: boolean; editing: GuideCost | null }) {
  return (
    <div id="guide-costs" className="mb-8">
      <Card
        title="Guide Costs"
        description="Added to every tour with transport, by the guide choice made on the Transport step: the fee for each day of the tour and the accommodation for each night, in rupees. Accommodation marked 'only where the hotel gives no room' is charged for the nights spent in a hotel that does not offer accommodation for the guide or driver (a field of the hotel)."
      >
        {canWrite && editing ? (
          <div className="mb-5 rounded-lg border border-line p-4">
            <p className="mb-3 text-sm font-semibold">
              {CHOICE[editing.guideType]}: {PERSON[editing.person]} {editing.kind === "FEE" ? "fee" : "accommodation"}
            </p>
            <ManagedForm
              action={saveGuideCostAction}
              hidden={{ id: editing.id, kind: editing.kind }}
              cancelHref={`${BASE}#guide-costs`}
              values={{ amountLkr: (editing.amountLkrCents / 100).toFixed(2), onlyIfHotelLacks: editing.onlyIfHotelLacks, active: editing.active }}
              fields={[
                { kind: "text", name: "amountLkr", label: editing.kind === "FEE" ? "Rupees for each tour day" : "Rupees for each night", required: true, inputMode: "decimal" },
                ...(editing.kind === "ACCOMMODATION" ? [{ kind: "checkbox" as const, name: "onlyIfHotelLacks", label: "Only where the hotel does not offer guide accommodation" }] : []),
                { kind: "checkbox", name: "active", label: "Charged" },
              ]}
            />
          </div>
        ) : null}
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Guide choice</th>
              <th className={TH}>Who</th>
              <th className={TH}>Charge</th>
              <th className={`${TH} text-right`}>Rupees</th>
              <th className={TH}>When</th>
              <th className={TH}>Status</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {items.map((c, i) => (
              <tr key={c.id} className="hover:bg-page">
                <td className={TD}>{i === 0 || items[i - 1]!.guideType !== c.guideType ? <strong>{CHOICE[c.guideType]}</strong> : ""}</td>
                <td className={TD}>{PERSON[c.person]}</td>
                <td className={TD}>{c.kind === "FEE" ? "Fee, each tour day" : "Accommodation, each night"}</td>
                <td className={`${TD} text-right tabular-nums`}>{rupees(c.amountLkrCents)}</td>
                <td className={TD}>{c.kind === "FEE" ? "Always" : c.onlyIfHotelLacks ? "Only where the hotel gives no room" : "Regardless of the hotel"}</td>
                <td className={TD}>{c.active ? <StatusBadge status="confirmed" label="Charged" /> : <StatusBadge status="draft" label="Switched off" />}</td>
                {canWrite ? (
                  <td className={TD}>
                    <Link href={`${BASE}?gc=${c.id}#guide-costs`} className="font-semibold text-link hover:text-link-hover">
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
    </div>
  );
}
