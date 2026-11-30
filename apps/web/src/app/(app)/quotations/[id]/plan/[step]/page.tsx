import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { photoButtonIds } from "@/components/place-photos-button";
import { RESTAURANT_CATEGORIES, SPECIAL_EVENTS, SPECIAL_REQUEST_MIN_GUESTS } from "@/modules/masterdata";
import { StatusBadge } from "@/components/status-badge";
import { Alert, Card, PageHeader } from "@/components/ui/layout";
import {
  getAttractionRefs,
  getDestinationNames,
  listDestinations,
  listArrivalCharges,
  listDietaryCategories,
  listMealPlans,
  listOfferedDietaryCategories,
  listNationalities,
  listPropertyTypes,
  ratedDestinations,
  restaurantsOpen,
  seasonFor,
  hotelsWithSpecialRate,
  specialItemsFor,
} from "@/modules/masterdata/server";
import { addDaysIso, badgeFor, segmentOnDate, segmentsOf, STATUS_LABEL, STEPS, stepApplies, stepFromSlug, TRIP_TYPE_LABEL, TRIP_TYPES, tripDates, tripNights, weekday, type StepNumber } from "@/modules/quotation";
import { activityChoices, otherHotelOptions, stayOptions, transportFacts, type StayOptions } from "@/modules/quotation/server";
import { getSetting } from "@/modules/settings/server";
import { loadQuotation, one, parseId } from "../../../_lib/load";
import { ActivitiesStep } from "../../../_components/activities-step";
import { DestinationsForm } from "../../../_components/destinations-form";
import { MealsForm, type MealNight } from "../../../_components/meals-form";
import { IssueList, StepFrame, Stepper } from "../../../_components/wizard-chrome";
import { ViewSwitch } from "../../../_components/view-switch";
import { StayStep, type HotelFilterState, type OtherHotels } from "../../../_components/stay-step";
import { TransportStep } from "../../../_components/transport-step";
import { TripForm } from "../../../_components/trip-form";
import { saveDestinationsAction, saveMealsAction, saveSpecialRequestsAction, saveTripAction } from "../../../actions";
import { SpecialRequestsForm, type SpecialEventView } from "../../../_components/special-requests-form";
import { shortDate, weekdayDate } from "../../../_components/quote-view";

export const metadata: Metadata = { title: "Plan Tour" };

export default async function PlanStepPage({ params, searchParams }: PageProps<"/quotations/[id]/plan/[step]">) {
  const { id: rawId, step: slug } = await params;
  const id = parseId(rawId);
  const step = stepFromSlug(slug);
  if (!step) notFound();
  if (step === 7) redirect(`/quotations/${id}`);
  const sp = await searchParams;
  const { actor, quotation: q } = await loadQuotation(id);
  if (!q.can.edit) redirect(`/quotations/${id}`);
  const { plan, priced } = q;
  const n = step as StepNumber;
  if (!stepApplies(n, plan.tripType)) redirect(n === 6 ? `/quotations/${id}` : `/quotations/${id}/plan/activities`);
  const meta = STEPS[n - 1]!;

  const body = await (async () => {
    switch (n) {
      case 1: {
        const nationalities = await listNationalities();
        const season = plan.startDate ? await seasonFor(plan.startDate).catch(() => null) : null;
        return (
          <Card title="Tell us about the trip" description="Prices depend on the guest's nationality, the dates (season) and the party. You can leave at any step and come back: the Draft is saved.">
            <TripForm
              action={saveTripAction}
              quotationId={id}
              nationalities={nationalities.map((x) => ({ code: x.code, name: x.name }))}
              tripTypes={TRIP_TYPES.map((t) => ({ value: t, label: TRIP_TYPE_LABEL[t] }))}
              season={season?.name ?? null}
              returnTo={q.pricingBasis === "SHEET" ? "sheet" : undefined}
              values={{
                clientName: plan.clientName,
                tripType: plan.tripType,
                nationality: plan.nationality ?? "",
                startDate: plan.startDate ?? "",
                endDate: plan.endDate ?? "",
                arrivalFlight: plan.arrival.flight,
                arrivalTime: plan.arrival.time ?? "",
                departureFlight: plan.departure.flight,
                departureTime: plan.departure.time ?? "",
                adults: plan.adults || "",
                kidAges: plan.kidAges,
                infants: plan.infants,
                notes: plan.notes,
              }}
            />
          </Card>
        );
      }
      case 2: {
        const destinations = await listDestinations();
        return (
          <Card title="Destinations and nights" description="Choose each place the group stays, in order, and how many nights at each. The nights must add up to the length of the trip.">
            <DestinationsForm
              action={saveDestinationsAction}
              quotationId={id}
              destinations={destinations.map((d) => ({ id: d.id, name: d.name }))}
              initial={plan.destinations}
              arrivalPointId={plan.arrival.pointId}
              departurePointId={plan.departure.pointId}
              tripNights={tripNights(plan)}
              needsPoints={plan.tripType !== "ACCOMMODATION_ONLY"}
              tripType={plan.tripType}
              photoIds={[...(await photoButtonIds("destination", destinations.map((d) => d.id)))]}
            />
          </Card>
        );
      }
      case 3: {
        const segments = segmentsOf(plan);
        const names = await getDestinationNames(segments.map((s) => s.destinationId));
        const changing = one(sp.change) !== undefined ? Number(one(sp.change)) : null;
        // ADR 0045: the hotel categories on offer, and the category and star category the Agent narrowed to (in the address)
        const CATEGORY_NAMES = ["Hotel", "Villa", "Apartment", "Boutique Hotel", "Bungalow"];
        const types = await listPropertyTypes();
        const categories = CATEGORY_NAMES.flatMap((name) => types.filter((t) => t.name === name));
        const hotelTypeId = categories.find((c) => c.name === "Hotel")?.id ?? null;
        const catId = Number(one(sp.cat));
        const cat = categories.some((c) => c.id === catId) ? catId : null;
        // star categories can be several (?star=3&star=4&star=nc); only a Hotel has them
        const asked = [sp.star].flat().filter((v): v is string => typeof v === "string");
        const stars = cat !== null && cat === hotelTypeId ? ["1", "2", "3", "4", "5", "nc"].filter((s) => asked.includes(s)) : [];
        const hotelFilter = cat === null ? undefined : { typeId: cat, stars: stars.map((s) => (s === "nc" ? ("NONE" as const) : Number(s))) };
        const options = new Map<number, StayOptions | null>();
        for (const seg of segments) {
          const chosen = plan.stays.some((s) => s.position === seg.position);
          if (!chosen || changing === seg.position) options.set(seg.position, await stayOptions(actor, id, seg.position, hotelFilter));
        }
        const [diets, mealPlans] = await Promise.all([listDietaryCategories(), listMealPlans()]);
        // the search for a hotel in any destination (a GET form on the page): which stay it is for, the words and the destination asked for
        const findFor = Number(one(sp.for));
        const findText = (one(sp.find) ?? "").trim().slice(0, 60);
        const findArea = Number(one(sp.area)) > 0 ? Number(one(sp.area)) : null;
        const searching = Number.isInteger(findFor) && segments.some((s) => s.position === findFor) && (findText.length >= 2 || findArea !== null);
        const others: OtherHotels = {
          position: Number.isInteger(findFor) ? findFor : -1,
          text: findText,
          areaId: findArea,
          options: searching ? await otherHotelOptions(actor, id, findFor, { text: findText, destinationId: findArea }, hotelFilter) : null,
          areas: await ratedDestinations(),
        };
        if (!segments.length) {
          return (
            <Alert tone="info">
              Choose the destinations and nights on <Link className="font-semibold underline" href={`/quotations/${id}/plan/destinations`}>step 2</Link> first.
            </Alert>
          );
        }
        const keep: Record<string, string> = {};
        if (changing !== null) keep.change = String(changing);
        if (Number.isInteger(findFor) && searching) {
          keep.for = String(findFor);
          if (findText) keep.find = findText;
          if (findArea) keep.area = String(findArea);
        }
        const filter: HotelFilterState = { categories, hotelTypeId, cat, stars, keep, active: cat !== null };
        return (
          <StayStep
            quotation={q}
            segments={segments.map((s) => {
              // the one meal plan of every night at this hotel, or "" when the nights differ (an older per-night choice)
              const plans = new Set(Array.from({ length: s.nights }, (_, i) => plan.days.find((d) => d.date === addDaysIso(s.checkIn, i))?.mealPlan ?? "BB"));
              return { position: s.position, destinationName: names.get(s.destinationId) ?? "", checkIn: s.checkIn, checkOut: s.checkOut, nights: s.nights, mealPlan: plans.size === 1 ? [...plans][0]! : "" };
            })}
            options={options}
            changing={changing}
            dietaryNames={Object.fromEntries(diets.map((d) => [d.id, d.name]))}
            others={others}
            mealPlans={mealPlans.map((m) => ({ code: m.code, name: m.name }))}
            filter={filter}
            bandLimits={q.agentView ? { low: Number(await getSetting("pricing.hotel_band_low_usd")), mid: Number(await getSetting("pricing.hotel_band_mid_usd")) } : null}
          />
        );
      }
      case 4: {
        const segments = segmentsOf(plan);
        // the nights and the departure day: the arrival day and the departure day can have an extra meal too
        const dates = tripDates(plan);
        const [diets, extraKm] = await Promise.all([listOfferedDietaryCategories(), getSetting("pricing.outside_meal_extra_km")]);
        const names = await getDestinationNames(segments.map((s) => s.destinationId));
        const nights: MealNight[] = [];
        for (const [i, date] of dates.entries()) {
          const kind = i === 0 ? "ARRIVAL" : i === dates.length - 1 ? "DEPARTURE" : "NIGHT";
          const seg = kind === "DEPARTURE" ? segments[segments.length - 1] : segments.find((s) => date >= s.checkIn && date < s.checkOut);
          const stay = seg ? priced.stays.find((s) => s.position === seg.position) : undefined;
          // a hotel can be chosen yet unpriceable on some meal plan: meals must stay editable so the Agent can fix it
          const chosen = !!seg && plan.stays.some((s) => s.position === seg.position);
          const problem = seg && chosen && !stay ? (priced.issues.find((i) => i.code === `stay_price_${seg.position}`)?.message ?? "The hotel chosen here cannot be priced.") : null;
          const saved = plan.days.find((d) => d.date === date);
          const dietary = Object.fromEntries((saved?.dietary ?? []).map((x) => [x.dietaryId, x.guests]));
          const restaurants = seg && stay ? await restaurantsOpen(seg.destinationId, date, Object.keys(dietary).map(Number)) : [];
          nights.push({
            date,
            kind,
            // a Bed and Breakfast night saved with "dinner outside" before the meals could be chosen shows that dinner as ticked
            extraMeals: saved?.extraMeals.length ? saved.extraMeals : saved?.outsideDinner ? ["DINNER"] : [],
            label: `${weekdayDate(date)}${kind === "ARRIVAL" ? ", arrival day" : kind === "DEPARTURE" ? ", departure day" : ""}${weekday(date) === 1 ? " (a Monday)" : ""}`,
            destinationName: seg ? names.get(seg.destinationId) ?? "" : "",
            hotel: stay?.property ?? (chosen ? "Hotel chosen" : null),
            problem,
            mealPlan: kind === "DEPARTURE" ? "" : (saved?.mealPlan ?? "BB"),
            outsideMeals: saved?.outsideMeals ?? false,
            dietary,
            // each meal has its own restaurant; a day saved before that has one for all its meals
            mealRestaurants: Object.fromEntries((saved?.mealRestaurants ?? []).map((m) => [m.meal, m.restaurantId])),
            restaurantId: saved?.restaurantId ?? null,
            restaurants: restaurants.map((r) => ({ id: r.id, name: r.name, category: r.category })),
          });
        }
        if (!dates.length) return <Alert tone="info">Set the trip dates first.</Alert>;
        // the charges of the arrival day (ADR 0050): the mandatory ones are shown as included, the on-request ones can be ticked; no prices for the Agent
        const arrivalOffer = plan.tripType === "ACCOMMODATION_ONLY" ? [] : (await listArrivalCharges()).filter((c) => c.active);
        const arrival = arrivalOffer.length
          ? { mandatory: arrivalOffer.filter((c) => c.mandatory).map((c) => c.name), optional: arrivalOffer.filter((c) => !c.mandatory).map((c) => ({ id: c.id, name: c.name, checked: plan.arrivalCharges.requested.includes(c.id) })) }
          : null;
        // ADR 0049: only a group of 11 or more can add a conference or a gala dinner; the box is hidden for a smaller one (and saving the trip drops them)
        const showSpecial = priced.summary.guests >= SPECIAL_REQUEST_MIN_GUESTS;
        const specialEvents: SpecialEventView[] = [];
        const restaurantsByDate: Record<string, { id: number; name: string; category: string | null }[]> = {};
        if (showSpecial) {
          for (const e of SPECIAL_EVENTS) {
            const items = await specialItemsFor(e.code);
            const current = plan.specialRequests.find((r) => r.event === e.code);
            specialEvents.push({
              code: e.code,
              name: e.name,
              venues: [...e.venues],
              includes: items.includes.map((i) => i.name),
              addOns: items.addOns.map((a) => ({ id: a.id, name: a.name })),
              hotels: await hotelsWithSpecialRate(e.code),
              current: current ? { date: current.date, venue: current.venue, propertyId: current.propertyId, restaurantId: current.restaurantId, addOnIds: current.addOnIds } : null,
            });
          }
          for (const date of tripDates(plan)) {
            const seg = segmentOnDate(segments, date);
            restaurantsByDate[date] = seg ? (await restaurantsOpen(seg.destinationId, date)).map((r) => ({ id: r.id, name: r.name, category: r.category })) : [];
          }
        }
        return (
          <>
          <Card title="Extras, day by day" description="Add the extra meals bought outside the hotel, the dietary needs and a restaurant for each day, the arrival day and the departure day included. Days open once the hotel and room are chosen.">
            <MealsForm action={saveMealsAction} quotationId={id} nights={nights} dietary={diets.map((d) => ({ id: d.id, name: d.name }))} guests={priced.summary.guests} extraKm={Number(extraKm)} tripType={plan.tripType} categories={[...RESTAURANT_CATEGORIES]} arrival={arrival} />
          </Card>
          {showSpecial ? (
            <Card title="Special Requests" description={`For groups of ${SPECIAL_REQUEST_MIN_GUESTS} or more guests: a conference or a gala dinner. Each is priced from the hotel's or restaurant's own rates, per person for the package and the add-ons as Head Office has set them.`}>
              <div id="special-requests" />
              <SpecialRequestsForm action={saveSpecialRequestsAction} quotationId={id} events={specialEvents} dates={tripDates(plan).map((d) => ({ value: d, label: weekdayDate(d) }))} restaurantsByDate={restaurantsByDate} />
            </Card>
          ) : null}
          </>
        );
      }
      case 5: {
        const choices = await activityChoices(actor, id);
        const refs = await getAttractionRefs(plan.activities.flatMap((a) => (a.attractionId ? [a.attractionId] : [])));
        return <ActivitiesStep quotation={q} choices={choices} names={Object.fromEntries(refs.map((r) => [r.id, { name: r.name, tukTuk: r.tukTuk }]))} />;
      }
      case 6: {
        const facts = await transportFacts(actor, id);
        return <TransportStep quotation={q} facts={facts} />;
      }
    }
  })();

  const here = priced.issues.filter((i) => i.step === n);
  return (
    <>
      <PageHeader
        title={`Plan Tour: ${meta.label}`}
        description={`${q.reference}${q.clientName ? ` · ${q.clientName}` : ""}`}
        actions={
          <>
            {q.can.seeSheet ? <ViewSwitch id={id} current="steps" /> : null}
            <StatusBadge status={badgeFor(q.shownStatus)} label={STATUS_LABEL[q.shownStatus]} />
          </>
        }
      />
      <StepFrame id={id} priced={priced} agentView={q.agentView} stepper={<Stepper id={id} current={n} tripType={plan.tripType} reached={q.step} issues={priced.issues} editable />}>
        {one(sp.saved) ? <Alert tone="success">Draft saved. {plan.startDate ? `Dates: ${shortDate(plan.startDate)} onwards.` : ""}</Alert> : null}
        {q.lastComment && q.status === "DRAFT" && n === 1 ? (
          <Alert tone="info">
            <strong>{q.managerName ?? "Your Manager"} returned this quotation:</strong> {q.lastComment}
          </Alert>
        ) : null}
        {body}
        {here.length ? (
          <Card title="On this step">
            <IssueList issues={here} id={id} only={n} />
          </Card>
        ) : null}
      </StepFrame>
      <p className="mt-6 text-xs text-muted">
        {n < 7 ? `Step ${n} of 7. ` : ""}Your changes are saved as a Draft whenever you press a save button; find it later under Quotations.
      </p>
    </>
  );
}
