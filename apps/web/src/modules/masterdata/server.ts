/** masterdata - server-only public API. */
export { importLegacy, markRated } from "./legacy-import";
export type { ImportReport } from "./legacy-import";
export * from "./schema";
export { seedDemoData } from "./demo";
export type { DemoReport } from "./demo";
export { findRate, setRate, demoHidden } from "./rates";
export type { Currency, FeeClass, FoundRate, RateKey, SetRateInput } from "./rates";
export {
  activePromotions,
  attractionsFor,
  distanceKm,
  getNationality,
  guideAccommodationRate,
  guideRulesFor,
  listDestinations,
  listDietaryCategories,
  listMealPlans,
  listMiscCostTypes,
  listNationalities,
  miscCostRate,
  packageRate,
  perKmRate,
  priceAttraction,
  promotionDiscount,
  restaurantsOpen,
  seasonFor,
  sumMoney,
  toUsdCents,
  tukTukFare,
  vehicleFor,
  vehicleRatePerKm,
} from "./reference";
export type {
  AttractionLine,
  AttractionPrice,
  AttractionRef,
  DestinationRef,
  Distance,
  Money,
  NationalityRef,
  PromotionRef,
  RestaurantRef,
  SeasonRef,
  VehicleChoice,
} from "./reference";
export { nightsOf, priceRoom, suggestProperties } from "./hotels";
export type { CancellationTerm, ContractRef, PropertySuggestion, RoomOption, RoomPrice, StayRequest, SuggestionQuery, SuggestionResult } from "./hotels";
export { allocateAdults, occupancyFor, priceStay } from "./stay-pricing";
export type { PriceLine } from "./stay-pricing";
export { runRateSync, listSyncRuns, getSyncRun } from "./sheet/run";
export type { RunDiff, SyncOutcome, SyncRunRow, SyncTrigger } from "./sheet/run";
export { googleCredentials, googleSheetSource, memorySource } from "./sheet/google";
export type { SheetSource } from "./sheet/google";
export { parseSheet, TAB as SHEET_TABS } from "./sheet/parse";
export type { RawTabs, SyncError } from "./sheet/parse";
export type { DiffEntry, DiffKind } from "./sheet/plan";
export {
  expiryState,
  getOverview,
  getPropertyDetail,
  isRateFamily,
  listFleet,
  listProperties,
  listRateFamily,
  listReference,
  listSeasons,
  rateCurrency,
  rateSubjects,
  RATE_FAMILY_INFO,
  searchGuides,
  setContractStatus,
} from "./admin";
export type { ContractDetail, ExpiryState, Overview, PropertyDetail, PropertyListItem, RateGridRow, RateRowView, VehicleView } from "./admin";
