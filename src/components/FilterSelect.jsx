import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';

/**
 * Green dropdown with a search box and a check mark on the chosen item.
 *
 *  options      [{ value, label, keywords? }]   keywords = extra text the search also matches
 *  value        the chosen option's value ('' means "All" / nothing chosen)
 *  allLabel     text of the "All ..." choice. Leave it out for a required choice.
 *  placeholder  what the button says while nothing is chosen (required choices)
 */
export default function FilterSelect({
  label, value, onChange, options, allLabel, searchPlaceholder = 'Search...', placeholder = 'Choose…',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const listId = useId();

  // close on outside click / Escape; focus the search box when opening
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    searchRef.current?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () => options.filter((o) => !q || `${o.label} ${o.keywords ?? ''}`.toLowerCase().includes(q)),
    [options, q],
  );
  const showAll = Boolean(allLabel) && (!q || allLabel.toLowerCase().includes(q));

  const selected = options.find((o) => o.value === value);
  const buttonText = selected ? selected.label : (allLabel ?? placeholder);

  const choose = (v) => {
    onChange(v);
    setOpen(false);
    setQuery('');
  };

  const onSearchKey = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();               // don't submit a surrounding form
    if (showAll && !q) choose('');
    else if (shown[0]) choose(shown[0].value);
  };

  return (
    <div className="fs" ref={rootRef}>
      {label && <span className="fs-label">{label}</span>}

      <button
        type="button"
        className="fs-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={label ? `${label}: ${buttonText}` : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{buttonText}</span>
        <span className="fs-caret" aria-hidden="true">▼</span>
      </button>

      {open && (
        <div className="fs-panel">
          <label className="fs-search">
            <Search size={16} />
            <input
              ref={searchRef}
              type="text"
              value={query}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
            />
          </label>

          <ul className="fs-list" id={listId} role="listbox">
            {showAll && (
              <li role="option" aria-selected={!selected} className={!selected ? 'on' : ''} onClick={() => choose('')}>
                <span>{allLabel}</span>{!selected && <Check size={18} />}
              </li>
            )}
            {shown.map((o) => (
              <li
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                className={o.value === value ? 'on' : ''}
                onClick={() => choose(o.value)}
              >
                <span>{o.label}</span>{o.value === value && <Check size={18} />}
              </li>
            ))}
            {!showAll && shown.length === 0 && <li className="fs-empty">No matches</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
