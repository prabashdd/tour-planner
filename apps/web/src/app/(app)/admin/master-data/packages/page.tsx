import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listAttractionsAdmin, listPackages } from "@/modules/masterdata/server";
import { money, numParam, one, SubNav } from "../ui";
import { deletePackageAction, savePackageAction } from "./actions";

export const metadata: Metadata = { title: "Packages" };
const BASE = "/admin/master-data/packages";

export default async function PackagesPage({ searchParams }: PageProps<"/admin/master-data/packages">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const packages = await listPackages();
  const editing = editId ? packages.find((p) => p.id === editId) : undefined;
  // The list of sites to choose from: every attraction (names include the place, so duplicates are easy to tell apart).
  const sites = canWrite && (creating || editing) ? (await listAttractionsAdmin({ pageSize: 500 })).items : [];

  return (
    <>
      <PageHeader
        title="Site tour packages"
        description="Combined tickets that cover several sites (for example the Anuradhapura pass), with the sites each one includes (FR-7.9, FR-17.5). The price per person is a Package rate on the Rates page."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New package</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {canWrite && (creating || editing) ? (
        <div className="mb-6">
          <Card title={editing ? `Edit ${editing.name}` : "New package"}>
            <ManagedForm
              action={savePackageAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={BASE}
              values={editing ? { name: editing.name, attractionIds: editing.sites.map((s) => String(s.id)) } : {}}
              fields={[
                { kind: "text", name: "name", label: "Package name", required: true, wide: true },
                { kind: "checks", name: "attractionIds", label: "Sites included", options: sites.map((s) => ({ value: String(s.id), label: `${s.name} (${s.destination})` })) },
              ]}
            />
            {editing ? (
              <form action={deletePackageAction} className="mt-4 border-t border-line pt-4">
                <input type="hidden" name="id" value={editing.id} />
                <Button type="submit" variant="secondary">
                  Delete this package
                </Button>
              </form>
            ) : null}
          </Card>
        </div>
      ) : null}

      {packages.length === 0 ? (
        <EmptyState title="No packages yet" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Package</th>
              <th className={TH}>Sites included</th>
              <th className={`${TH} text-right`}>Price per person</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {packages.map((p) => (
              <tr key={p.id} className="hover:bg-page">
                <td className={TD}>
                  <strong>{p.name}</strong> {p.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                </td>
                <td className={TD}>{p.sites.length ? p.sites.map((s) => s.name).join(", ") : <span className="text-muted">None</span>}</td>
                <td className={`${TD} text-right tabular-nums`}>
                  {p.price ? (
                    money(p.price, "USD")
                  ) : (
                    <Link href="/admin/master-data/rates?family=PACKAGE" className="text-link hover:text-link-hover">
                      Set a price
                    </Link>
                  )}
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
