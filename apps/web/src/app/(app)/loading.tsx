/** Shown inside the signed-in frame while a page loads its data (the frame itself stays on screen). */
export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-9 w-1/3 animate-pulse rounded-md bg-divider" />
      <div className="h-4 w-2/3 animate-pulse rounded-md bg-divider" />
      <div className="h-48 animate-pulse rounded-lg bg-divider" />
    </div>
  );
}
