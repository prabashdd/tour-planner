import { getSetting } from "@/modules/settings/server";

/**
 * The exchange rate rupee prices are converted at (Settings > Exchange rate), in the top bar of the office roles. A rate in rupees (a vehicle's per-km rate, a Tuk Tuk
 * fare) is turned into dollars with it, and a quotation keeps the rate it was priced at. Agents do not see rupee prices, so they are not shown it.
 */
export async function ExchangeRateChip() {
  const rate = Number(await getSetting("pricing.usd_to_lkr"));
  return (
    <div className="hidden text-right md:block" title="The rate rupee prices are converted to US dollars at. Head Office changes it in Settings.">
      <p className="text-sm font-bold leading-tight tabular-nums">Rs {rate.toLocaleString("en-US", { maximumFractionDigits: 2 })}</p>
      <p className="text-xs text-muted">per US dollar</p>
    </div>
  );
}
