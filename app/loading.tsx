export default function Loading() {
  return (
    <div className="space-y-10" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-80" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 ">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-80" />
        ))}
      </div>
    </div>
  );
}
