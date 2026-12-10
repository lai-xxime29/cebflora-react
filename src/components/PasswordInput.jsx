import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

// A password box with a small eye button that shows or hides what was typed.
// It takes the same props as a normal <input> (id, value, onChange, required, aria-*, ...).
export default function PasswordInput({ style, ...props }) {
  const [show, setShow] = useState(false);
  const [top, setTop] = useState('50%');
  const inputRef = useRef(null);

  // keep the eye centred on the box itself, whatever spacing the page puts around the input
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return undefined;
    const place = () => setTop(input.offsetTop + input.offsetHeight / 2);
    place();
    window.addEventListener('resize', place);
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(place);
      observer.observe(input);
    }
    return () => {
      window.removeEventListener('resize', place);
      if (observer) observer.disconnect();
    };
  }, []);

  const label = show ? 'Hide password' : 'Show password';

  return (
    <div className="pw-field" style={{ position: 'relative' }}>
      <input {...props} ref={inputRef} type={show ? 'text' : 'password'} style={{ ...style, paddingRight: 46 }} />
      <button
        type="button"
        className="pw-toggle"
        style={{ top }}
        aria-label={label}
        aria-pressed={show}
        title={label}
        onMouseDown={(e) => e.preventDefault()} /* keeps the cursor in the box when the eye is clicked */
        onClick={() => setShow((s) => !s)}
      >
        {show ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
