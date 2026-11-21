import Image from "next/image";

/** Full Serene Travels logo (single brand-pink artwork: reads on both light and dark surfaces). */
export function BrandLogo({ className = "h-12 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/brand/serene-travels-logo.svg"
      alt="Serene Travels"
      width={718}
      height={483}
      className={className}
      priority
      unoptimized
    />
  );
}
