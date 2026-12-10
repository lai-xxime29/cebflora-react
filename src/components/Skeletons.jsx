// Loading placeholders with the "shine sweep" (styles live in dashboard.css).
// They are decorative: the wrapper carries role="status" + aria-busy for screen readers.

export function PlantCardSkeleton() {
  return (
    <div className="skeleton-card" aria-hidden="true">
      <div className="skeleton skeleton-photo" />
      <div className="skeleton skeleton-line" style={{ width: '68%' }} />
      <div className="skeleton skeleton-line" style={{ width: '42%' }} />
    </div>
  );
}

export function PlantGridSkeleton({ count = 4 }) {
  return (
    <div className="plant-grid" role="status" aria-busy="true" aria-label="Loading plants">
      {Array.from({ length: count }, (_, i) => <PlantCardSkeleton key={i} />)}
    </div>
  );
}

export function SpecimenSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading specimens of the day">
      <div className="specimen-tab skeleton-tab" aria-hidden="true">
        <span className="skeleton" style={{ display: 'block', width: 190, height: 20 }} />
      </div>
      <div className="specimen-card skeleton-specimen" aria-hidden="true">
        <div className="specimen-photo skeleton" />
        <div className="specimen-info">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-line" style={{ width: '96%' }} />
          <div className="skeleton skeleton-line" style={{ width: '88%' }} />
          <div className="skeleton skeleton-line" style={{ width: '62%' }} />
          <div className="skeleton-tags">
            {Array.from({ length: 5 }, (_, i) => <span key={i} className="skeleton skeleton-pill" />)}
          </div>
        </div>
      </div>
    </div>
  );
}
