import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Tag, GitBranch, Leaf, Layers, Gamepad2, Play, RotateCcw, Timer, Flame, Trophy, Check, X,
  ChevronLeft, ChevronRight, Sparkles, Target,
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { describeError } from '../lib/errors';
import { DIFFICULTY, QUESTION_COUNT, buildQuestions, normalizePlants, shuffle } from '../lib/quizEngine';
import '../styles/quiz.css';

const MIN_PLANTS = 3;

const TYPES = [
  { id: 'names', title: 'Name Match', Icon: Tag,
    blurb: 'Link local names to scientific names.',
    example: 'Which local name matches Diospyros blancoi?' },
  { id: 'classify', title: 'Classify It', Icon: GitBranch,
    blurb: 'Place a plant in its family, order, genus and more.',
    example: 'Which family does Bakhaw belong to?' },
  { id: 'specimen', title: 'Spot the Specimen', Icon: Leaf,
    blurb: 'Pick the plant that fits a group.',
    example: 'Which specimen best fits the family Arecaceae?' },
];
const KIND_LABEL = Object.fromEntries(TYPES.map((t) => [t.id, t.title]));

const MODES = [
  { id: 'flash', title: 'Flashcards', Icon: Layers,
    blurb: 'Flip a card, check yourself, and sort what you know from what you are still learning.',
    points: ['No timer', 'Review the cards you missed'] },
  { id: 'test', title: 'Test mode', Icon: Gamepad2,
    blurb: 'Multiple choice against the clock. Faster answers and streaks earn more points.',
    points: ['Timed questions', 'Score and streaks'] },
];

const PRAISE = ['Correct!', 'Nice one!', 'Spot on!', 'You got it!'];
const CONFETTI_COLORS = ['#ffd24d', '#c8e363', '#8ef929', '#ff7a7a', '#5ab0ff', '#c792ff'];

function rankFor(accuracy) {
  if (accuracy >= 90) return { title: 'Taxonomy Master', note: 'Flawless field knowledge.' };
  if (accuracy >= 70) return { title: 'Botanist', note: 'A strong grasp of the plant kingdom.' };
  if (accuracy >= 40) return { title: 'Sprout', note: 'Growing nicely. A quick review will help.' };
  return { title: 'Seedling', note: 'Everyone starts somewhere. Try the flashcards, then play again.' };
}

// ---------- small shared pieces ----------

function Prompt({ parts }) {
  return parts.map((p, i) => {
    const cls = `${p.i ? 'sci' : ''} ${p.b ? 'key' : ''}`.trim();
    return <span key={i} className={cls || undefined}>{p.t}</span>;
  });
}

function ProgressBar({ done, total, label }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <div className="progress-fill" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </div>
  );
}

function useCountUp(target, duration = 900) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setValue(target); return undefined; }
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      setValue(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

const CONFETTI_LIFETIME_MS = 6000;   // longest piece: 0.8s delay + 4.4s fall, plus a little spare

function Confetti() {
  const [alive, setAlive] = useState(true);
  const pieces = useMemo(() => Array.from({ length: 42 }, (_, i) => ({
    key: i,
    style: {
      left: `${Math.random() * 100}%`,
      background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      animationDelay: `${Math.random() * 0.8}s`,
      animationDuration: `${2.6 + Math.random() * 1.8}s`,
      '--spin': `${360 + Math.floor(Math.random() * 540)}deg`,
    },
  })), []);

  // remove the pieces once they have fallen, so none can be left stranded on screen
  useEffect(() => {
    const id = setTimeout(() => setAlive(false), CONFETTI_LIFETIME_MS);
    return () => clearTimeout(id);
  }, []);

  if (!alive || typeof document === 'undefined') return null;

  // Rendered into <body> so a transformed or filtered ancestor (common on mobile layouts)
  // cannot turn position: fixed into "positioned inside the page" and strand the pieces.
  return createPortal(
    <div className="confetti" aria-hidden="true">{pieces.map((p) => <i key={p.key} style={p.style} />)}</div>,
    document.body,
  );
}

// ---------- flashcards ----------

function FlashGame({ questions, notice, onQuit, onAgain, onStudy }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [marks, setMarks] = useState({});      // question id -> 'known' | 'learning'
  const [done, setDone] = useState(false);
  const topRef = useRef(null);
  const latest = useRef({});
  const q = questions[index];

  const mark = (status) => {
    setMarks((m) => ({ ...m, [q.id]: status }));
    if (index + 1 >= questions.length) { setDone(true); return; }
    setIndex(index + 1);
    setFlipped(false);
  };
  const back = () => {
    if (index === 0) return;
    setIndex(index - 1);
    setFlipped(false);
  };
  const exit = () => {
    if (window.confirm('Leave these flashcards? Your progress will be lost.')) onQuit();
  };

  useEffect(() => { latest.current = { mark, back, done }; });

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || latest.current.done) return;
      if (e.key === 'ArrowRight') latest.current.mark('known');
      else if (e.key === 'ArrowLeft') latest.current.mark('learning');
      else if ((e.key === ' ' || e.key === 'Enter') && !(e.target instanceof HTMLElement && e.target.closest('button'))) {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { topRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [index, done]);

  if (done) {
    const known = questions.filter((x) => marks[x.id] === 'known');
    const learning = questions.filter((x) => marks[x.id] !== 'known');
    return (
      <div className="results" ref={topRef}>
        {learning.length === 0 && <Confetti />}
        <div className="results-hero">
          <span className="rank-icon"><Layers size={34} aria-hidden="true" /></span>
          <h2 className="rank-title">{learning.length === 0 ? 'Deck mastered!' : 'Deck finished'}</h2>
          <p>
            You knew <strong>{known.length}</strong> of {questions.length} cards.
            {learning.length > 0 && ` ${learning.length} to review.`}
          </p>
        </div>
        <ProgressBar done={known.length} total={questions.length} label="Cards known" />
        <div className="results-actions">
          {learning.length > 0 && (
            <button type="button" className="quiz-btn primary" onClick={() => onStudy(learning)}>
              <Layers size={18} aria-hidden="true" /> Review {learning.length} still learning
            </button>
          )}
          <button type="button" className={`quiz-btn ${learning.length > 0 ? '' : 'primary'}`} onClick={onAgain}>
            <RotateCcw size={18} aria-hidden="true" /> New deck
          </button>
          <button type="button" className="quiz-btn ghost" onClick={onQuit}>Change settings</button>
        </div>
      </div>
    );
  }

  const knownCount = Object.values(marks).filter((m) => m === 'known').length;
  const learningCount = Object.values(marks).filter((m) => m === 'learning').length;

  return (
    <div ref={topRef}>
      <div className="quiz-topbar">
        <button type="button" className="exit-btn" onClick={exit}>
          <ChevronLeft size={18} aria-hidden="true" /> Exit
        </button>
        <div className="progress-wrap">
          <span className="progress-label">Card {index + 1} of {questions.length}</span>
          <ProgressBar done={index} total={questions.length} label="Flashcard progress" />
        </div>
        <div className="hud">
          <span className="chip good"><Check size={14} aria-hidden="true" /> {knownCount}</span>
          <span className="chip bad"><X size={14} aria-hidden="true" /> {learningCount}</span>
        </div>
      </div>

      {notice && <p className="quiz-notice">{notice}</p>}

      <button
        key={q.id}
        type="button"
        className={`flash${flipped ? ' flipped' : ''}`}
        onClick={() => setFlipped((f) => !f)}
        aria-label={flipped ? 'Card showing the answer. Press to flip back.' : 'Card showing the question. Press to reveal the answer.'}
      >
        <span className="flash-inner">
          <span className="flash-face front" aria-hidden={flipped}>
            <span className="q-kind">{KIND_LABEL[q.kind]}</span>
            <span className="flash-text"><Prompt parts={q.parts} /></span>
            <span className="flash-hint">Tap or press Space to flip</span>
          </span>
          <span className="flash-face back" aria-hidden={!flipped}>
            <span className="q-kind">Answer</span>
            <span className={`flash-answer${q.answer.italic ? ' sci' : ''}`}>{q.answer.text}</span>
            <span className="flash-explain">{q.explain}</span>
            {q.lineage && <span className="feedback-lineage">{q.lineage}</span>}
          </span>
        </span>
      </button>

      <div className="flash-actions">
        <button type="button" className="quiz-btn ghost" onClick={back} disabled={index === 0}>
          <ChevronLeft size={18} aria-hidden="true" /> Back
        </button>
        <button type="button" className="flash-btn learning" onClick={() => mark('learning')}>
          <X size={20} aria-hidden="true" /> Still learning
        </button>
        <button type="button" className="flash-btn known" onClick={() => mark('known')}>
          <Check size={20} aria-hidden="true" /> Got it
        </button>
      </div>
      <p className="key-hint center">Space flips · ← still learning · → got it</p>
    </div>
  );
}

// ---------- timed test ----------

function Results({ score, log, bestStreak, total, onAgain, onQuit, onStudy }) {
  const correctCount = log.filter((l) => l.correct).length;
  const accuracy = total ? Math.round((correctCount / total) * 100) : 0;
  const rank = rankFor(accuracy);
  const shownScore = useCountUp(score);
  const missed = log.filter((l) => !l.correct);

  return (
    <div className="results">
      {accuracy >= 70 && <Confetti />}
      <div className="results-hero">
        <span className="rank-icon"><Trophy size={36} aria-hidden="true" /></span>
        <h2 className="rank-title">{rank.title}</h2>
        <p>{rank.note}</p>
      </div>

      <div className="stat-grid">
        <div className="stat"><span className="stat-value">{shownScore}</span><span className="stat-label">Points</span></div>
        <div className="stat">
          <span className="stat-value"><Target size={20} aria-hidden="true" /> {accuracy}%</span>
          <span className="stat-label">{correctCount} of {total} correct</span>
        </div>
        <div className="stat">
          <span className="stat-value"><Flame size={20} aria-hidden="true" /> {bestStreak}</span>
          <span className="stat-label">Best streak</span>
        </div>
      </div>

      <section className="review" aria-label="Review of missed questions">
        <h3>{missed.length === 0 ? 'No misses. A perfect round!' : `Review: ${missed.length} to revisit`}</h3>
        {missed.map(({ q, choice }) => (
          <article className="review-item" key={q.id}>
            <p className="review-q"><Prompt parts={q.parts} /></p>
            <p className="review-a">
              <span className="bad-text">
                <X size={14} aria-hidden="true" /> {choice === null ? 'No answer (time ran out)' : q.options[choice].text}
              </span>
              <span className="good-text"><Check size={14} aria-hidden="true" /> {q.answer.text}</span>
            </p>
            {q.lineage && <p className="feedback-lineage">{q.lineage}</p>}
          </article>
        ))}
      </section>

      <div className="results-actions">
        <button type="button" className="quiz-btn primary" onClick={onAgain}>
          <RotateCcw size={18} aria-hidden="true" /> Play again
        </button>
        {missed.length > 0 && (
          <button type="button" className="quiz-btn" onClick={() => onStudy(missed.map((m) => m.q))}>
            <Layers size={18} aria-hidden="true" /> Study missed as flashcards
          </button>
        )}
        <button type="button" className="quiz-btn ghost" onClick={onQuit}>Change settings</button>
      </div>
    </div>
  );
}

function TestGame({ questions, difficulty, notice, onQuit, onAgain, onStudy }) {
  const total = DIFFICULTY[difficulty].seconds;
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState('question');   // question | feedback | done
  const [picked, setPicked] = useState(null);       // option index, or null if time ran out
  const [timeLeft, setTimeLeft] = useState(total);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [lastPoints, setLastPoints] = useState(0);
  const [log, setLog] = useState([]);
  const startRef = useRef(0);
  const nextBtn = useRef(null);
  const topRef = useRef(null);
  const latest = useRef({});
  const q = questions[index];

  const answer = (choice) => {
    if (phase !== 'question') return;
    const elapsed = (performance.now() - startRef.current) / 1000;
    const correct = choice === q.correct;
    let points = 0;
    let nextStreak = 0;
    if (correct) {
      nextStreak = streak + 1;
      const speed = Math.max(0, 1 - elapsed / total);          // 1 = instant, 0 = last moment
      points = Math.round(500 + 500 * speed) + Math.min(nextStreak - 1, 5) * 50;
    }
    setPicked(choice);
    setPhase('feedback');
    setScore((s) => s + points);
    setStreak(nextStreak);
    setBestStreak((b) => Math.max(b, nextStreak));
    setLastPoints(points);
    setLog((l) => [...l, { q, choice, correct, points }]);
  };

  const next = () => {
    if (index + 1 >= questions.length) { setPhase('done'); return; }
    setIndex(index + 1);
    setPicked(null);
    setTimeLeft(total);
    setPhase('question');
  };

  const exit = () => {
    if (window.confirm('Leave this quiz? Your progress will be lost.')) onQuit();
  };

  useEffect(() => { latest.current = { phase, question: q, answer, next }; });

  // every new question starts the clock
  useEffect(() => {
    if (phase !== 'question') return undefined;
    startRef.current = performance.now();
    setTimeLeft(total);
    const id = setInterval(() => {
      const left = Math.max(0, total - (performance.now() - startRef.current) / 1000);
      setTimeLeft(left);
      if (left <= 0) { clearInterval(id); latest.current.answer(null); }
    }, 100);
    return () => clearInterval(id);
  }, [phase, index, total]);

  // keyboard: 1-4 answer, Enter / Space for next
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const { phase: ph, question, answer: ans, next: go } = latest.current;
      if (ph === 'question' && /^[1-4]$/.test(e.key)) {
        const n = Number(e.key) - 1;
        if (n < question.options.length) ans(n);
      } else if (ph === 'feedback' && (e.key === 'Enter' || e.key === ' ')
        && !(e.target instanceof HTMLElement && e.target.closest('button'))) {
        e.preventDefault();
        go();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { if (phase === 'feedback') nextBtn.current?.focus(); }, [phase]);
  useEffect(() => { topRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [index]);

  if (phase === 'done') {
    return (
      <Results
        score={score} log={log} bestStreak={bestStreak} total={questions.length}
        onAgain={onAgain} onQuit={onQuit} onStudy={onStudy}
      />
    );
  }

  const answered = index + (phase === 'feedback' ? 1 : 0);
  const correct = phase === 'feedback' && picked === q.correct;
  const timedOut = phase === 'feedback' && picked === null;
  const pct = (timeLeft / total) * 100;

  return (
    <div ref={topRef}>
      <div className="quiz-topbar">
        <button type="button" className="exit-btn" onClick={exit}>
          <ChevronLeft size={18} aria-hidden="true" /> Exit
        </button>
        <div className="progress-wrap">
          <span className="progress-label">Question {index + 1} of {questions.length}</span>
          <ProgressBar done={answered} total={questions.length} label="Quiz progress" />
        </div>
        <div className="hud">
          {streak >= 2 && <span className="chip streak"><Flame size={14} aria-hidden="true" /> {streak}</span>}
          <span className="chip score"><Sparkles size={14} aria-hidden="true" /> {score}</span>
          <span className={`chip time${pct <= 30 && phase === 'question' ? ' low' : ''}`}>
            <Timer size={14} aria-hidden="true" /> {Math.ceil(timeLeft)}s
          </span>
        </div>
      </div>

      {notice && <p className="quiz-notice">{notice}</p>}

      <div className="quiz-card" key={q.id}>
        <span className="q-kind">{KIND_LABEL[q.kind]}</span>
        <h2 className="q-prompt"><Prompt parts={q.parts} /></h2>

        <div className={`timer${pct <= 30 && phase === 'question' ? ' low' : ''}`} aria-hidden="true">
          <div className="timer-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="answers">
          {q.options.map((o, i) => {
            let state = '';
            if (phase === 'feedback') {
              if (i === q.correct) state = ' correct';
              else if (i === picked) state = ' wrong';
              else state = ' dim';
            }
            return (
              <button
                key={`${q.id}-${i}`}
                type="button"
                className={`answer${state}`}
                data-slot={i}
                disabled={phase !== 'question'}
                onClick={() => answer(i)}
              >
                <span className="ans-key">{i + 1}</span>
                <span className={`ans-text${o.italic ? ' sci' : ''}`}>{o.text}</span>
                {phase === 'feedback' && i === q.correct && <Check className="ans-icon" size={22} aria-label="Correct answer" />}
                {phase === 'feedback' && i === picked && i !== q.correct && <X className="ans-icon" size={22} aria-label="Your answer" />}
              </button>
            );
          })}
        </div>

        {phase === 'feedback' && (
          <div className={`feedback ${correct ? 'good' : 'bad'}`} role="status">
            <div className="feedback-head">
              <strong>{timedOut ? "Time's up!" : correct ? PRAISE[index % PRAISE.length] : 'Not quite.'}</strong>
              {correct && <span className="points-pop">+{lastPoints}</span>}
            </div>
            <p>{q.explain}</p>
            {q.lineage && <p className="feedback-lineage">{q.lineage}</p>}
            <div className="next-row">
              <button ref={nextBtn} type="button" className="quiz-btn primary" onClick={next}>
                {index + 1 >= questions.length ? 'See results' : 'Next question'}
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              <span className="key-hint">or press Enter</span>
            </div>
          </div>
        )}
      </div>
      {phase === 'question' && <p className="key-hint center">Tip: press 1 to {q.options.length} to answer</p>}
    </div>
  );
}

// ---------- the page ----------

export default function Quiz() {
  const [plants, setPlants] = useState([]);
  const [loadState, setLoadState] = useState('loading');   // loading | ready | error
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);

  const [types, setTypes] = useState(TYPES.map((t) => t.id));
  const [difficulty, setDifficulty] = useState('easy');
  const [mode, setMode] = useState('test');
  const [setupError, setSetupError] = useState('');
  const [game, setGame] = useState(null);   // { mode, questions, notice, key }

  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    setLoadError('');
    (async () => {
      try {
        const { data, error, status } = await supabase.from('plants')
          .select('id, local_name, scientific_name, genus, family, order_name, class_name, phylum')
          .eq('status', 'published')
          .limit(2000);
        if (cancelled) return;
        if (error) {
          setLoadError(describeError(error, 'loading the plants for the quiz', status));
          setLoadState('error');
        } else {
          setPlants(normalizePlants(data));
          setLoadState('ready');
        }
      } catch (err) {
        if (cancelled) return;
        setLoadError(describeError(err, 'loading the plants for the quiz'));
        setLoadState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [reload]);

  const toggleType = (id) => {
    if (types.includes(id) && types.length === 1) {
      setSetupError('Keep at least one practice type selected.');
      return;
    }
    setSetupError('');
    setTypes((cur) => (cur.includes(id) ? cur.filter((t) => t !== id) : [...cur, id]));
  };

  const start = (modeOverride) => {
    const chosen = TYPES.map((t) => t.id).filter((id) => types.includes(id));
    const questions = buildQuestions(plants, chosen, difficulty);
    if (questions.length === 0) {
      setGame(null);
      setSetupError(
        'Those choices could not make any questions from the current plant records. '
        + 'Try another practice type, or add more published plants with local and scientific names.',
      );
      return;
    }
    setSetupError('');
    setGame({
      mode: modeOverride ?? mode,
      questions,
      notice: questions.length < QUESTION_COUNT
        ? `Only ${questions.length} questions could be built from the current plant records.` : '',
      key: `${Date.now()}`,
    });
  };

  const study = (qs) => {
    setGame({
      mode: 'flash',
      questions: shuffle(qs),
      notice: '',
      key: `${Date.now()}`,
    });
  };

  const tooFew = loadState === 'ready' && plants.length < MIN_PLANTS;
  const diff = DIFFICULTY[difficulty];

  if (game) {
    return (
      <div className="quiz">
        {game.mode === 'test' ? (
          <TestGame
            key={game.key} questions={game.questions} difficulty={difficulty} notice={game.notice}
            onQuit={() => setGame(null)} onAgain={() => start('test')} onStudy={study}
          />
        ) : (
          <FlashGame
            key={game.key} questions={game.questions} notice={game.notice}
            onQuit={() => setGame(null)} onAgain={() => start('flash')} onStudy={study}
          />
        )}
      </div>
    );
  }

  return (
    <div className="quiz">
      <header className="quiz-hero">
        <h1>Taxonomy Quiz</h1>
        <p>Test what you know about the plants in the CebFlora catalogue.</p>
        <span className="hero-chip">
          <Sparkles size={16} aria-hidden="true" />
          {loadState === 'ready'
            ? `${plants.length} ${plants.length === 1 ? 'plant' : 'plants'} in the question bank`
            : 'Loading the question bank…'}
        </span>
      </header>

      {loadState === 'loading' && (
        <div className="quiz-loading" role="status"><span className="spinner" aria-hidden="true" /> Gathering plant records…</div>
      )}

      {loadState === 'error' && (
        <div className="error-banner" role="alert">
          <p>{loadError}</p>
          <button type="button" className="quiz-btn" onClick={() => setReload((n) => n + 1)}>
            <RotateCcw size={16} aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {tooFew && (
        <p className="quiz-notice" role="status">
          The quiz needs at least {MIN_PLANTS} published plants with a scientific name, and there {plants.length === 1 ? 'is' : 'are'} only {plants.length} so far.
        </p>
      )}

      <section className="quiz-step" aria-labelledby="step-types">
        <h2 id="step-types"><span className="step-num">1</span> What do you want to practice?
          <small>Pick one or more</small></h2>
        <div className="choice-grid" role="group" aria-label="Question types">
          {TYPES.map(({ id, title, blurb, example, Icon }) => {
            const on = types.includes(id);
            return (
              <button
                key={id} type="button" role="checkbox" aria-checked={on}
                className={`choice${on ? ' selected' : ''}`} onClick={() => toggleType(id)}
              >
                <span className="choice-icon"><Icon size={26} aria-hidden="true" /></span>
                <span className="choice-title">{title}</span>
                <span className="choice-blurb">{blurb}</span>
                <span className="choice-example">“{example}”</span>
                <span className="choice-check" aria-hidden="true"><Check size={16} /></span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="quiz-step" aria-labelledby="step-diff">
        <h2 id="step-diff"><span className="step-num">2</span> Choose a difficulty</h2>
        <div className="diff-grid" role="radiogroup" aria-label="Difficulty">
          {Object.entries(DIFFICULTY).map(([id, d]) => (
            <button
              key={id} type="button" role="radio" aria-checked={difficulty === id}
              className={`diff ${id}${difficulty === id ? ' selected' : ''}`}
              onClick={() => setDifficulty(id)}
            >
              <span className="diff-top">
                <span className="diff-title">{d.label}</span>
                <span className="meter" aria-hidden="true">
                  {[1, 2, 3].map((n) => <i key={n} className={n <= d.level ? 'on' : ''} />)}
                </span>
              </span>
              <span className="diff-blurb">{d.blurb}</span>
              <span className="diff-time"><Timer size={14} aria-hidden="true" /> {d.seconds} seconds per question</span>
            </button>
          ))}
        </div>
      </section>

      <section className="quiz-step" aria-labelledby="step-mode">
        <h2 id="step-mode"><span className="step-num">3</span> Pick a game mode</h2>
        <div className="mode-grid" role="radiogroup" aria-label="Game mode">
          {MODES.map(({ id, title, blurb, points, Icon }) => (
            <button
              key={id} type="button" role="radio" aria-checked={mode === id}
              className={`mode-card${mode === id ? ' selected' : ''}`} onClick={() => setMode(id)}
            >
              <span className="mode-icon"><Icon size={30} aria-hidden="true" /></span>
              <span className="choice-title">{title}</span>
              <span className="choice-blurb">{blurb}</span>
              <span className="mode-points">
                {points.map((p) => <span key={p}><Check size={13} aria-hidden="true" /> {p}</span>)}
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="quiz-start-bar">
        {setupError && <p className="setup-error" role="alert">{setupError}</p>}
        <p className="start-summary">
          {QUESTION_COUNT} {mode === 'test' ? 'questions' : 'cards'} · {diff.label}
          {mode === 'test' ? ` · ${diff.seconds}s each` : ' · no timer'}
        </p>
        <button
          type="button" className="quiz-start"
          disabled={loadState !== 'ready' || tooFew}
          onClick={() => start()}
        >
          <Play size={20} aria-hidden="true" /> {mode === 'test' ? 'Start the test' : 'Start flashcards'}
        </button>
      </div>
    </div>
  );
}