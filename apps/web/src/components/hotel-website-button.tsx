import { buttonClass } from "@/components/ui/button";
import { hotelWebsiteLink } from "@/modules/masterdata/server";

const ICON = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/**
 * The "Hotel website" button next to a chosen hotel: opens the hotel's own website in a new tab (ADR 0022). A hotel with no website gets no button.
 * It replaces the photos of hotels, so there is no lookup, no key and nothing stored.
 */
export async function HotelWebsiteButton({ propertyId, href: known }: { propertyId: number; /** The link when the caller has already looked it up (a list does it for all its hotels at once): a null is "no website". */ href?: string | null }) {
  const href = known !== undefined ? known : await hotelWebsiteLink(propertyId);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
      <svg {...ICON}>
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        <path d="M15 3h6v6" />
        <path d="M10 14 21 3" />
      </svg>
      Hotel website
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
