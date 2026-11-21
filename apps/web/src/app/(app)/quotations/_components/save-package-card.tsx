import { ActionForm } from "@/components/action-form";
import { Card } from "@/components/ui/layout";
import { TextAreaField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { savePackageAction } from "../../packages/actions";

/** FR-15.1: keep this completed plan as a starting point for other clients. The client's name, notes, nationality and flights are left out. */
export function SavePackageCard({ quotationId, defaultName, canShare }: { quotationId: number; defaultName: string; canShare: boolean }) {
  return (
    <Card title="Save as a package" description="Keep this trip as a starting point for a new quotation for a different client. The client's name, notes, nationality and flights are left out; everything you chose stays.">
      <ActionForm action={savePackageAction} className="flex flex-col gap-4">
        <input type="hidden" name="quotationId" value={quotationId} />
        <TextField label="Package name" name="name" defaultValue={defaultName} required id="package-name" />
        <TextAreaField label="Description" name="description" id="package-description" hint="Optional: what it is, who it suits." />
        {canShare ? (
          <label className="flex items-center gap-2 text-sm font-semibold text-ink-2">
            <input type="checkbox" name="shared" className="h-4 w-4 accent-brand" /> Share with every Agent
          </label>
        ) : null}
        <div>
          <SubmitButton variant="secondary">Save to My Packages</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}
