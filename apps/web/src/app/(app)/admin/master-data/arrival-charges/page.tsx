import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listArrivalCharges } from "@/modules/masterdata/server";
import { formatUsd } from "@/modules/shared";
import { numParam, one, SubNav } from "../ui";
import { saveArrivalChargeAction } from "./actions";

export const metadata: Metadata = { title: "Arrival charges" };
const BASE = "/admin/master-data/arrival-charges";

export default async function ArrivalChargesPage({ searchParams }: PageProps<"/admin/master-data/arrival-charges">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const charges = await listArrivalCharges();
  const editId = numParam(sp.edit);
  const editing = editId ? (charges.find((c) => c.id === editId) ?? null) : null;
  const creating = one(sp.new) === "1";
  const missing = charges.filter((c) => c.active && c.priceCents === null);

  return (
    <>
      <PageHeader
        title="Arrival charges"
        description="The charges of the arrival day. A mandatory charge is added to every quotation with transport; an on-request charge is added when the Agent asks for it. The price is the default in US dollars, once per arrival; a Manager can change it on a quotation."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New charge</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}
      {missing.length ? (
        <div className="mb-5">
          <Alert tone="error">
            No price is set for {missing.map((c) => c.name).join(", ")}. A quotation that needs one cannot be completed until it has a price (here, or entered by a Manager on the quotation).
          </Alert>
        </div>
      ) : null}

      {canWrite && (creating || editing) ? (
        <div className="mb-6">
          <Card title={editing ? `Edit ${editing.name}` : "New charge"}>
            <ManagedForm
              action={saveArrivalChargeAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={BASE}
              values={editing ? { name: editing.name, kind: editing.mandatory ? "MANDATORY" : "ON_REQUEST", price: editing.priceCents === null ? "" : (editing.priceCents / 100).toFixed(2), sort: editing.sort, active: editing.active } : { kind: "ON_REQUEST", sort: 0, active: true }}
              fields={[
                { kind: "text", name: "name", label: "Name", required: true },
                {
                  kind: "select",
                  name: "kind",
                  label: "Applies",
                  required: true,
                  options: [
                    { value: "MANDATORY", label: "Mandatory: on every quotation" },
                    { value: "ON_REQUEST", label: "On request: when the Agent asks" },
                  ],
                },
                { kind: "text", name: "price", label: "Default price (US dollars)", inputMode: "decimal", hint: "Once per arrival. Leave blank until it is known." },
                { kind: "number", name: "sort", label: "Order in the list", step: "1" },
                { kind: "checkbox", name: "active", label: "Offered" },
              ]}
            />
          </Card>
        </div>
      ) : null}

      <TableWrap>
        <thead>
          <tr>
            <th className={TH}>Charge</th>
            <th className={TH}>Applies</th>
            <th className={`${TH} text-right`}>Default price</th>
            <th className={TH}>Status</th>
            {canWrite ? <th className={TH} /> : null}
          </tr>
        </thead>
        <tbody>
          {charges.map((c) => (
            <tr key={c.id} className="hover:bg-page">
              <td className={TD}>
                <strong>{c.name}</strong>
              </td>
              <td className={TD}>{c.mandatory ? "Mandatory" : "On request"}</td>
              <td className={`${TD} text-right tabular-nums`}>{c.priceCents === null ? <span className="text-muted">Not set</span> : formatUsd(c.priceCents)}</td>
              <td className={TD}>{c.active ? <StatusBadge status="confirmed" label="Offered" /> : <StatusBadge status="draft" label="Switched off" />}</td>
              {canWrite ? (
                <td className={TD}>
                  <Link href={`${BASE}?edit=${c.id}`} className="font-semibold text-link hover:text-link-hover">
                    Edit
                  </Link>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}
