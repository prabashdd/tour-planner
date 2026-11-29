import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getGuide, listGuideCosts, listLanguages, searchGuides } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { addLanguageAction, saveGuideAction } from "./actions";
import { GuideCostsCard } from "./guide-costs-card";

export const metadata: Metadata = { title: "Guides" };
const BASE = "/admin/master-data/guides";

export default async function GuidesPage({ searchParams }: PageProps<"/admin/master-data/guides">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const q = one(sp.q);
  const page = numParam(sp.page) ?? 1;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [result, languages, editing, guideCosts] = await Promise.all([searchGuides({ q, page }), listLanguages(), editId ? getGuide(editId) : Promise.resolve(null), listGuideCosts()]);
  const costId = numParam(sp.gc);
  const input = "h-11 w-72 rounded-md border border-line-input bg-surface px-3 text-sm normal-case tracking-normal";

  return (
    <>
      <PageHeader
        title="Guides"
        description="National Guides with their languages. Only name, contact and town are kept here."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New guide</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      <GuideCostsCard items={guideCosts} canWrite={canWrite} editing={costId ? (guideCosts.find((c) => c.id === costId) ?? null) : null} />

      {canWrite && (creating || editing) ? (
        <div className="mb-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Card title={editing ? `Edit ${editing.name}` : "New guide"}>
            <ManagedForm
              action={saveGuideAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={BASE}
              values={editing ? { guideNo: editing.guideNo, name: editing.name, phone: editing.phone, email: editing.email, town: editing.town, languageIds: editing.languageIds.map(String), active: editing.active } : { active: true }}
              fields={[
                { kind: "text", name: "guideNo", label: "Guide number", required: true },
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "text", name: "phone", label: "Phone" },
                { kind: "email", name: "email", label: "Email" },
                { kind: "text", name: "town", label: "Town" },
                { kind: "checkbox", name: "active", label: "Available" },
                { kind: "checks", name: "languageIds", label: "Languages", options: languages.map((l) => ({ value: String(l.id), label: l.name })) },
              ]}
            />
          </Card>
          <Card title="Add a language" description="If a language is missing from the list.">
            <ManagedForm action={addLanguageAction} columns={1} fields={[{ kind: "text", name: "name", label: "Language", required: true }]} submitLabel="Add language" />
          </Card>
        </div>
      ) : null}

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Search
          <input name="q" defaultValue={q} placeholder="Name, guide number or town" className={input} />
        </label>
        <Button type="submit" variant="secondary">
          Search
        </Button>
        <Link href={BASE} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>
      {result.items.length === 0 ? (
        <EmptyState title="No guides match" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Name</th>
              <th className={TH}>Guide no.</th>
              <th className={TH}>Town</th>
              <th className={TH}>Languages</th>
              <th className={TH}>Phone</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {result.items.map((g) => (
              <tr key={g.id}>
                <td className={TD}>
                  {g.name}
                  {g.active ? "" : <span className="ml-2 text-xs text-muted">not available</span>}
                </td>
                <td className={TD}>{g.guideNo}</td>
                <td className={TD}>{g.town ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>{g.languages || <span className="text-muted">-</span>}</td>
                <td className={TD}>{g.phone ?? <span className="text-muted">-</span>}</td>
                {canWrite ? (
                  <td className={TD}>
                    <Link href={`${BASE}?edit=${g.id}`} className="font-semibold text-link hover:text-link-hover">
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath={BASE} params={{ q }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
