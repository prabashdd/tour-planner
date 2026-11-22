import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getDemoInventory } from "@/modules/masterdata/server";

export const metadata: Metadata = { title: "Demo data" };

/** What in master data is still invented demo data, so it can be replaced with real data and then removed before go-live (docs/go-live.md). */
export default async function DemoDataPage() {
  await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const inv = await getDemoInventory();
  return (
    <>
      <PageHeader title="Demo data" description="Invented hotels, fees, promotions and lists, flagged DEMO, so quotations can be tried before the real data is loaded. Replace each kind below with the real data, then remove what is left." />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/admin/master-data" className="font-semibold text-link hover:text-link-hover">
          ← Master data
        </Link>
      </p>

      {inv.total === 0 ? (
        <Alert tone="success">No demo data is left.</Alert>
      ) : (
        <Alert tone="info">
          {inv.total} demo record{inv.total === 1 ? "" : "s"} still in master data. &quot;Show demo data&quot; in Settings, System, hides them from quotations; they are removed at go-live once the real data is in.
        </Alert>
      )}

      <div className="mt-6 flex max-w-5xl flex-col gap-6">
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>What</th>
              <th className={`${TH} text-right`}>Demo records</th>
              <th className={TH}>Replace with</th>
              <th className={TH}>Where</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((i) => (
              <tr key={i.key}>
                <td className={`${TD} font-semibold`}>{i.label}</td>
                <td className={`${TD} text-right tabular-nums`}>{i.count}</td>
                <td className={`${TD} text-sm text-ink-2`}>{i.replaceWith}</td>
                <td className={TD}>
                  <Link href={i.href} className="font-semibold text-link hover:text-link-hover">
                    Open
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>

        <Card title="Attractions priced from demo fees" description={`${inv.attractionsOnDemo.length} attraction${inv.attractionsOnDemo.length === 1 ? "" : "s"} still use the invented fees (the same set for almost all of them); ${inv.attractionsReal} already have a real fee. A quotation with one of these is priced on placeholder numbers.`}>
          {inv.attractionsOnDemo.length === 0 ? (
            <p className="text-sm text-muted">Every attraction has a real fee.</p>
          ) : (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">Show the {inv.attractionsOnDemo.length} attractions</summary>
              <ul className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                {inv.attractionsOnDemo.map((a) => (
                  <li key={a.id}>
                    <Link href={`/admin/master-data/attractions?q=${encodeURIComponent(a.name)}`} className="font-semibold text-link hover:text-link-hover">
                      {a.name}
                    </Link>
                    <span className="text-muted">
                      {" "}
                      · {a.destination}
                      {a.active ? "" : " · switched off"}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      </div>
    </>
  );
}
