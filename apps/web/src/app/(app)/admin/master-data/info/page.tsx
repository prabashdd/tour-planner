import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getInfoArticle, INFO_CATEGORIES, listDestinations, listInfoArticles, type InfoCategory } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { deleteInfoAction, saveInfoAction } from "./actions";

export const metadata: Metadata = { title: "Info articles" };
const BASE = "/admin/master-data/info";
const CATEGORY_LABEL: Record<InfoCategory, string> = {
  GENERAL: "General",
  DESTINATION: "Destinations",
  HOTEL: "Hotels",
  ACTIVITY: "Activities",
  TRANSPORT: "Transport",
  GUIDE: "Guides",
  TRAVEL_TIP: "Travel tips",
  VISA: "Visa information",
  WEATHER: "Weather",
};

export default async function InfoAdminPage({ searchParams }: PageProps<"/admin/master-data/info">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const q = one(sp.q);
  const categoryParam = one(sp.category) as InfoCategory | undefined;
  const category = categoryParam && INFO_CATEGORIES.includes(categoryParam) ? categoryParam : undefined;
  const destinationId = numParam(sp.destinationId);
  const page = numParam(sp.page) ?? 1;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [result, destinations, editing] = await Promise.all([listInfoArticles({ q, category, destinationId, page }), listDestinations(), editId ? getInfoArticle(editId) : Promise.resolve(null)]);
  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
  const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";

  return (
    <>
      <PageHeader
        title="Info articles"
        description="Reference information Agents read in the Info module: destinations, hotels, activities, transport, guides, travel tips, visa and weather (FR-16). Unpublished articles are hidden from Agents."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New article</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {canWrite && (creating || editing) ? (
        <div className="mb-6">
          <Card title={editing ? "Edit article" : "New article"}>
            <ManagedForm
              action={saveInfoAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={BASE}
              columns={1}
              values={editing ? { category: editing.category, destinationId: editing.destinationId, title: editing.title, body: editing.body, published: editing.published } : { category: "GENERAL", published: true }}
              fields={[
                { kind: "select", name: "category", label: "Category", options: INFO_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] })) },
                { kind: "select", name: "destinationId", label: "About a destination", blankLabel: "Not about one place", options: destinations.map((d) => ({ value: String(d.id), label: d.name })) },
                { kind: "text", name: "title", label: "Title", required: true },
                { kind: "textarea", name: "body", label: "Text", rows: 12, required: true },
                { kind: "checkbox", name: "published", label: "Published (visible to Agents)" },
              ]}
            />
            {editing && canWrite ? (
              <form action={deleteInfoAction} className="mt-4 border-t border-line pt-4">
                <input type="hidden" name="id" value={editing.id} />
                <Button type="submit" variant="secondary">
                  Delete this article
                </Button>
              </form>
            ) : null}
          </Card>
        </div>
      ) : null}

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className={label}>
          Search title
          <input name="q" defaultValue={q} className={`${select} w-56 normal-case tracking-normal`} />
        </label>
        <label className={label}>
          Category
          <select name="category" defaultValue={category ?? ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All</option>
            {INFO_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Destination
          <select name="destinationId" defaultValue={destinationId ?? ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All</option>
            {destinations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href={BASE} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>

      {result.items.length === 0 ? (
        <EmptyState title="No articles match" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Title</th>
              <th className={TH}>Category</th>
              <th className={TH}>Destination</th>
              <th className={TH}>Length</th>
              <th className={TH}>Status</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {result.items.map((a) => (
              <tr key={a.id} className="hover:bg-page">
                <td className={TD}>
                  <strong>{a.title}</strong>
                </td>
                <td className={TD}>{CATEGORY_LABEL[a.category as InfoCategory] ?? a.category}</td>
                <td className={TD}>{a.destination ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>{a.length.toLocaleString("en-US")} characters</td>
                <td className={TD}>{a.published ? <StatusBadge status="confirmed" label="Published" /> : <StatusBadge status="draft" label="Hidden" />}</td>
                {canWrite ? (
                  <td className={TD}>
                    <Link href={`${BASE}?edit=${a.id}`} className="font-semibold text-link hover:text-link-hover">
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath={BASE} params={{ q, category, destinationId: destinationId ? String(destinationId) : undefined }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
