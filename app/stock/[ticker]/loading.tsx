export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-[28rem]" />
      <div className="skeleton h-96" />
    </div>
  );
}
