export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 bg-canvas-ground">
      <div className="flex flex-col items-center gap-3">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-forest-200 border-t-forest-800" />
        <p className="text-sm text-earth-muted">Loading…</p>
      </div>
    </div>
  );
}
