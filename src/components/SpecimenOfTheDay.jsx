import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cap, displayName, photosOf } from '../lib/plants';

// Pills shown under the description, in taxonomic order. `keys` lists the column names to try
// (class and order are reserved words in SQL, so they are sometimes stored as class_name / order_name).
const TAXON_TAGS = [
  { label: 'Phylum', keys: ['phylum'] },
  { label: 'Class', keys: ['class', 'class_name', 'taxon_class'] },
  { label: 'Order', keys: ['order', 'order_name', 'taxon_order'] },
  { label: 'Family', keys: ['family'] },
  { label: 'Genus', keys: ['genus'] },
  { label: 'Ecological zone', keys: ['ecological_zone'], format: cap },
];

// Only the ones this plant actually has, so there are never empty pills.
function tagsOf(plant) {
  return TAXON_TAGS.map(({ label, keys, format }) => {
    const key = keys.find((k) => plant[k]);
    if (!key) return null;
    const text = String(plant[key]);
    return { label, value: format ? format(text) : text };
  }).filter(Boolean);
}

export default function SpecimenOfTheDay({ items }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);

  if (items.length === 0) {
    return (
      <section className="specimen">
        <div className="specimen-tab">Specimens of the day</div>
        <div className="specimen-card empty-card">No published plants yet. Check back soon.</div>
      </section>
    );
  }

  const s = items[Math.min(index, items.length - 1)];
  const photo = photosOf(s)[0]?.url;
  const tags = tagsOf(s);

  return (
    <section className="specimen">
      <div className="specimen-tab">Specimens of the day</div>

      {/* key={s.id} replays the slide-in each time you switch */}
      <article
        className="specimen-card clickable"
        key={s.id}
        role="link"
        tabIndex={0}
        onClick={() => navigate(`/plants/${s.id}`)}
        onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/plants/${s.id}`); }}
      >
        <div className={`specimen-photo${photo ? '' : ' empty'}`}>
          {photo && <img src={photo} alt={displayName(s)} />}
        </div>

        <div className="specimen-info">
          <h2>
            <span className="local-name">{displayName(s)}</span>
            <span className="bar">|</span>
            <em className="sci-name">{s.scientific_name}</em>
          </h2>
          <p>{s.description || 'No description yet.'}</p>
          {tags.length > 0 && (
            <ul className="tags">
              {tags.map((t) => (
                <li className="tag" key={t.label} title={`${t.label}: ${t.value}`}>{t.value}</li>
              ))}
            </ul>
          )}
        </div>
      </article>

      {items.length > 1 && (
        <div className="dots">
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              className={i === index ? 'active' : ''}
              aria-label={`Show ${displayName(item)}`}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}