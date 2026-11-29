import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Card, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import type { DefaultDistance } from "@/modules/masterdata/server";
import { saveDefaultDistanceAction } from "./actions";

const BASE = "/admin/master-data/distances";

/** The Default Distances block (ADR 0051): the drives added to every tour with transport, which a Manager can remove from one quotation. */
export function DefaultDistancesCard({ items, canWrite, editing, creating }: { items: DefaultDistance[]; canWrite: boolean; editing: DefaultDistance | null; creating: boolean }) {
  const start = items.filter((i) => i.position === "START");
  const end = items.filter((i) => i.position === "END");
  const sum = (rows: DefaultDistance[]) => rows.filter((r) => r.active).reduce((s, r) => s + r.km, 0);
  const rows = (title: string, list: DefaultDistance[]) =>
    list.map((d, i) => (
      <tr key={d.id} className="hover:bg-page">
        <td className={TD}>{i === 0 ? title : ""}</td>
        <td className={TD}>
          <strong>
            {d.fromName} to {d.toName}
          </strong>
        </td>
        <td className={`${TD} text-right tabular-nums`}>{d.km} km</td>
        <td className={TD}>{d.active ? <StatusBadge status="confirmed" label="Added" /> : <StatusBadge status="draft" label="Switched off" />}</td>
        {canWrite ? (
          <td className={TD}>
            <Link href={`${BASE}?dd=${d.id}#default-distances`} className="font-semibold text-link hover:text-link-hover">
              Edit
            </Link>
          </td>
        ) : null}
      </tr>
    ));
  return (
    <div id="default-distances" className="mt-8">
      <Card
        title="Default Distances"
        description={`Added to every tour with transport, before and after the trip itself: ${sum(start)} km at the start and ${sum(end)} km at the end. Costed at the vehicle's per-kilometre rate like any other distance. A Manager can remove any of them from a quotation.`}
      >
        {canWrite && (creating || editing) ? (
          <div className="mb-5 rounded-lg border border-line p-4">
            <ManagedForm
              action={saveDefaultDistanceAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={`${BASE}#default-distances`}
              values={editing ? { position: editing.position, fromName: editing.fromName, toName: editing.toName, km: String(editing.km), sort: editing.sort, active: editing.active } : { position: "START", sort: 0, active: true }}
              fields={[
                {
                  kind: "select",
                  name: "position",
                  label: "Driven",
                  required: true,
                  options: [
                    { value: "START", label: "At the start of the tour (first entries)" },
                    { value: "END", label: "At the end of the tour (last entries)" },
                  ],
                },
                { kind: "text", name: "fromName", label: "From", required: true },
                { kind: "text", name: "toName", label: "To", required: true },
                { kind: "text", name: "km", label: "Distance (km)", required: true, inputMode: "decimal" },
                { kind: "number", name: "sort", label: "Order within its group", step: "1" },
                { kind: "checkbox", name: "active", label: "Added to tours" },
              ]}
            />
          </div>
        ) : canWrite ? (
          <div className="mb-4">
            <LinkButton href={`${BASE}?newDd=1#default-distances`} variant="secondary">
              New default distance
            </LinkButton>
          </div>
        ) : null}
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Driven</th>
              <th className={TH}>Drive</th>
              <th className={`${TH} text-right`}>Distance</th>
              <th className={TH}>Status</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {rows("First entries", start)}
            {rows("Last entries", end)}
          </tbody>
        </TableWrap>
      </Card>
    </div>
  );
}
