// Static card: no flip, no hover zoom, all text always visible.
// (Kept under the name FlipCard so Landing.jsx doesn't need to change.)
export default function FlipCard({ className = '', children }) {
  return <div className={`loc ${className}`}>{children}</div>;
}