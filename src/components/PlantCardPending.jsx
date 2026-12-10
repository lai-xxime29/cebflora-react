// src/components/PlantCardPending.jsx
// Placeholder shown in a .plant-grid while a plant's details are loading.
export default function PlantCardPending() {
  return (
    <div className="skeleton-card" role="status" aria-label="Loading plant">
      <div className="skeleton skeleton-photo" />
      <div className="skeleton skeleton-line" style={{ width: '60%' }} />
      <div className="skeleton skeleton-line" style={{ width: '40%' }} />
    </div>
  );
}
