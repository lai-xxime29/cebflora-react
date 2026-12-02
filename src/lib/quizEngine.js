// src/lib/quizEngine.js
// Builds quiz questions from plant records. Pure logic, no React and no database calls.

export const QUESTION_COUNT = 15;

// style = how wrong answers are picked: 'far' = clearly different, 'random' = mixed, 'close' = look-alikes
export const DIFFICULTY = {
  easy: {
    label: 'Easy', seconds: 20, optionCount: 4, style: 'far', level: 1,
    ranks: ['family'],
    blurb: 'Common groups and clearly different choices.',
  },
  medium: {
    label: 'Medium', seconds: 15, optionCount: 4, style: 'random', level: 2,
    ranks: ['family', 'order', 'cls'],
    blurb: 'More ranks, with a mix of look-alike choices.',
  },
  hard: {
    label: 'Hard', seconds: 10, optionCount: 4, style: 'close', level: 3,
    ranks: ['genus', 'family', 'order', 'cls', 'phylum'],
    blurb: 'Close relatives as choices, and scientific names only.',
  },
};

const RANK_LABEL = { family: 'family', genus: 'genus', order: 'order', cls: 'class', phylum: 'phylum' };

const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const norm = (v) => clean(v).toLowerCase();

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Rows from the `plants` table -> the shape used here. Plants without a scientific name are dropped. */
export function normalizePlants(rows) {
  return (rows ?? [])
    .map((r) => ({
      id: r.id,
      local: clean(r.local_name),
      sci: clean(r.scientific_name),
      genus: clean(r.genus),
      family: clean(r.family),
      order: clean(r.order_name),
      cls: clean(r.class_name),
      phylum: clean(r.phylum),
    }))
    .filter((p) => p.sci);
}

const lineage = (p) => [p.phylum, p.cls, p.order, p.family, p.genus].filter(Boolean).join(' › ');
const fullName = (p) => (p.local ? `${p.local} (${p.sci})` : p.sci);

// How closely related two plants are (higher = closer relatives)
function closeness(a, b) {
  const eq = (x, y) => Boolean(x) && norm(x) === norm(y);
  return (eq(a.genus, b.genus) ? 5 : 0) + (eq(a.family, b.family) ? 4 : 0) + (eq(a.order, b.order) ? 3 : 0)
    + (eq(a.cls, b.cls) ? 2 : 0) + (eq(a.phylum, b.phylum) ? 1 : 0);
}

// Wrong answers for one field. Never returns the right answer, anything in `exclude`, or repeats.
function distractorValues(plants, get, answerPlant, count, style, exclude = []) {
  const skip = new Set([norm(get(answerPlant)), ...exclude.map(norm)]);
  const best = new Map();
  for (const p of plants) {
    const value = clean(get(p));
    const key = norm(value);
    if (!value || skip.has(key)) continue;
    const score = closeness(p, answerPlant);
    const prev = best.get(key);
    if (!prev || score > prev.score) best.set(key, { value, score });
  }
  const list = shuffle([...best.values()]);
  if (style === 'close') list.sort((a, b) => b.score - a.score);
  else if (style === 'far') list.sort((a, b) => a.score - b.score);
  return list.slice(0, count).map((c) => c.value);
}

let questionSeq = 0;
function assemble({ kind, plant, parts, answer, distractors, explain }) {
  const options = shuffle([{ ...answer, isAnswer: true }, ...distractors]);
  return {
    id: `q${++questionSeq}`,
    kind,
    parts,                                   // [{ t: text, i?: italic, b?: key term }]
    explain,
    lineage: lineage(plant),
    answer: { text: answer.text, italic: Boolean(answer.italic) },
    options: options.map((o) => ({ text: o.text, italic: Boolean(o.italic) })),
    correct: options.findIndex((o) => o.isAnswer),
  };
}

// How a plant is named inside a question prompt
function plantName(plant, difficulty, ctx) {
  const localIsUnique = plant.local && ctx.localCount.get(norm(plant.local)) === 1;
  if (difficulty === 'hard' || !localIsUnique) return { text: plant.sci, italic: true };
  if (difficulty === 'easy') return { text: plant.local, italic: false };
  return Math.random() < 0.5 ? { text: plant.local, italic: false } : { text: plant.sci, italic: true };
}

// "Which local name matches the scientific name X?"  /  "Which scientific name belongs to Y?"
function makeNames(ctx, plant, difficulty) {
  if (!plant.local || !plant.sci) return null;
  const { style, optionCount } = DIFFICULTY[difficulty];
  const want = optionCount - 1;

  if (Math.random() < 0.5) {
    const alsoRight = ctx.plants.filter((p) => norm(p.sci) === norm(plant.sci)).map((p) => p.local);
    const wrong = distractorValues(ctx.plants, (p) => p.local, plant, want, style, alsoRight);
    if (wrong.length === 0) return null;
    return assemble({
      kind: 'names',
      plant,
      parts: [{ t: 'Which local name matches the scientific name ' }, { t: plant.sci, i: true }, { t: '?' }],
      answer: { text: plant.local, italic: false },
      distractors: wrong.map((text) => ({ text, italic: false })),
      explain: `${plant.sci} is known locally as ${plant.local}.`,
    });
  }

  const alsoRight = ctx.plants.filter((p) => norm(p.local) === norm(plant.local)).map((p) => p.sci);
  const wrong = distractorValues(ctx.plants, (p) => p.sci, plant, want, style, alsoRight);
  if (wrong.length === 0) return null;
  return assemble({
    kind: 'names',
    plant,
    parts: [{ t: 'Which scientific name belongs to the plant known locally as ' }, { t: plant.local, b: true }, { t: '?' }],
    answer: { text: plant.sci, italic: true },
    distractors: wrong.map((text) => ({ text, italic: true })),
    explain: `${plant.local} is the local name of ${plant.sci}.`,
  });
}

// "Which family does Bakhaw belong to?"
function makeClassify(ctx, plant, difficulty) {
  const { style, optionCount, ranks } = DIFFICULTY[difficulty];
  const name = plantName(plant, difficulty, ctx);
  for (const rank of shuffle(ranks.filter((r) => plant[r]))) {
    const wrong = distractorValues(ctx.plants, (p) => p[rank], plant, optionCount - 1, style);
    if (wrong.length === 0) continue;
    const italic = rank === 'genus';
    return assemble({
      kind: 'classify',
      plant,
      parts: [
        { t: `Which ${RANK_LABEL[rank]} does ` },
        { t: name.text, i: name.italic, b: !name.italic },
        { t: ' belong to?' },
      ],
      answer: { text: plant[rank], italic },
      distractors: wrong.map((text) => ({ text, italic })),
      explain: `${fullName(plant)} belongs to the ${RANK_LABEL[rank]} ${plant[rank]}.`,
    });
  }
  return null;
}

// "Which specimen best fits the family Arecaceae?"
function makeSpecimen(ctx, plant, difficulty) {
  const { style, optionCount, ranks } = DIFFICULTY[difficulty];
  const label = (p) => (difficulty === 'hard' || !p.local ? { text: p.sci, italic: true } : { text: p.local, italic: false });

  for (const rank of shuffle(ranks.filter((r) => plant[r]))) {
    const answer = label(plant);
    // plants of the same group would also be right, so they are never offered as wrong answers
    const pool = ctx.plants.filter((p) => p.id !== plant.id && p[rank] && norm(p[rank]) !== norm(plant[rank]));
    const candidates = shuffle(pool.map((p) => ({ option: label(p), score: closeness(p, plant) })));
    if (style === 'close') candidates.sort((a, b) => b.score - a.score);
    else if (style === 'far') candidates.sort((a, b) => a.score - b.score);

    const chosen = [];
    const seen = new Set([norm(answer.text)]);
    for (const c of candidates) {
      if (chosen.length >= optionCount - 1) break;
      const key = norm(c.option.text);
      if (seen.has(key)) continue;
      seen.add(key);
      chosen.push(c.option);
    }
    if (chosen.length === 0) continue;

    const italic = rank === 'genus';
    return assemble({
      kind: 'specimen',
      plant,
      parts: [
        { t: `Which specimen best fits the ${RANK_LABEL[rank]} ` },
        { t: plant[rank], b: true, i: italic },
        { t: '?' },
      ],
      answer,
      distractors: chosen,
      explain: `${fullName(plant)} is in the ${RANK_LABEL[rank]} ${plant[rank]}.`,
    });
  }
  return null;
}

/**
 * Build up to `count` shuffled questions.
 * types: any of 'names' | 'classify' | 'specimen'. Returns fewer questions (or []) when the records are too thin.
 */
export function buildQuestions(plants, types, difficulty, count = QUESTION_COUNT) {
  const makers = { names: makeNames, classify: makeClassify, specimen: makeSpecimen };
  const active = types.filter((t) => makers[t]);
  if (!DIFFICULTY[difficulty] || active.length === 0 || plants.length < 2) return [];

  const localCount = new Map();
  for (const p of plants) {
    if (p.local) localCount.set(norm(p.local), (localCount.get(norm(p.local)) ?? 0) + 1);
  }
  const ctx = { plants, localCount };

  const questions = [];
  const seen = new Set();
  for (let pass = 0; pass < 3 && questions.length < count; pass += 1) {
    const queues = active.map((type) => ({ type, order: shuffle(plants), i: 0 }));
    let progressed = true;
    while (questions.length < count && progressed) {
      progressed = false;
      for (const queue of queues) {
        if (questions.length >= count) break;
        while (queue.i < queue.order.length) {
          const made = makers[queue.type](ctx, queue.order[queue.i], difficulty);
          queue.i += 1;
          if (!made) continue;
          const key = `${made.kind}|${made.parts.map((p) => p.t).join('')}`;
          if (seen.has(key)) continue;
          seen.add(key);
          questions.push(made);
          progressed = true;
          break;
        }
      }
    }
  }
  return shuffle(questions).slice(0, count);
}
