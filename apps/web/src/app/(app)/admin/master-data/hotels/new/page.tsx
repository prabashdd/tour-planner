import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Card, PageHeader } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listDestinations, listPropertyTypes } from "@/modules/masterdata/server";
import { checkHotelNameAction, saveHotelAction } from "../actions";
import { hotelFields } from "../hotel-fields";

export const metadata: Metadata = { title: "New hotel" };

export default async function NewHotelPage() {
  await requirePagePermission(PERMISSIONS.MASTERDATA_WRITE);
  const [destinations, types] = await Promise.all([listDestinations(), listPropertyTypes()]);
  return (
    <>
      <PageHeader title="New hotel" description="After saving you can add rooms, the child rule, dietary cover and inclusions. Rates come from the Google Sheet." />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/admin/master-data/hotels" className="font-semibold text-link hover:text-link-hover">
          ← All hotels
        </Link>
      </p>
      <Card>
        <ManagedForm action={saveHotelAction} cancelHref="/admin/master-data/hotels" values={{ childrenAllowed: true, active: true }} fields={hotelFields(destinations, types, checkHotelNameAction.bind(null, null))} submitLabel="Create hotel" />
      </Card>
    </>
  );
}
