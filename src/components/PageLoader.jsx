import '../styles/loading.css';

// Grey placeholder blocks with a shine sweeping across them.
// variant="auth"    -> the card used by Login, Forgot password and Reset password
// variant="landing" -> the landing page (navbar + hero)
export default function PageLoader({ variant = 'auth', fields = 2, tabs = false, brand = false }) {
  if (variant === 'landing') {
    return (
      <div className="skel-landing" role="status" aria-live="polite" aria-busy="true">
        <span className="skel-sr">Loading…</span>
        <div className="skel-nav" aria-hidden="true">
          <div className="skel-nav-brand">
            <span className="skel skel-circle" />
            <span className="skel skel-line" />
          </div>
          <div className="skel-nav-links">
            <span className="skel skel-pill" />
            <span className="skel skel-pill" />
          </div>
        </div>
        <div className="skel-hero" aria-hidden="true">
          <span className="skel skel-h1 w100" />
          <span className="skel skel-h1 w80" />
          <span className="skel skel-line w100" />
          <span className="skel skel-line w80" />
          <span className="skel skel-cta" />
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page" role="status" aria-live="polite" aria-busy="true">
      <span className="skel-sr">Loading…</span>
      <span className="skel skel-pill skel-return" aria-hidden="true" />
      <div className="auth-card skel-card" aria-hidden="true">
        {brand ? (
          <div className="skel-brand">
            <span className="skel skel-circle" />
            <div className="skel-brand-text">
              <span className="skel skel-line w60" />
              <span className="skel skel-line sm w40" />
            </div>
          </div>
        ) : (
          <>
            <span className="skel skel-title" />
            <span className="skel skel-line sm w80" style={{ marginBottom: 24 }} />
          </>
        )}
        {tabs && <span className="skel skel-tabs" />}
        {Array.from({ length: fields }, (_, i) => (
          <div className="skel-field" key={i}>
            <span className="skel skel-line sm w30" />
            <span className="skel skel-input" />
          </div>
        ))}
        <span className="skel skel-button" />
      </div>
    </div>
  );
}
