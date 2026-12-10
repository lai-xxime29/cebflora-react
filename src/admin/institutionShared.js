import { supabase } from '../lib/supabaseClient';

// Storage bucket created by institutions.sql
export const BUCKET = 'institution-images';

// Where an institution's public page lives on the site. Change this if your route is different.
export const PUBLIC_INSTITUTION_PATH = (id) => `/institutions/${id}`;

const SMALL_WORDS = new Set(['of', 'the', 'and', 'de', 'del', 'at', 'for']);

export const initialsOf = (name) =>
  String(name || '')
    .split(/\s+/)
    .filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()))
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';

export const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

// "https://x.supabase.co/storage/v1/object/public/institution-images/abc/logo.png" -> "abc/logo.png"
function pathFromPublicUrl(url) {
  if (!url) return '';
  const marker = `/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  if (i === -1) return '';
  try {
    return decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
  } catch {
    return '';
  }
}

// Best effort: a leftover file is not worth failing a save over
export async function removeByUrl(url) {
  const path = pathFromPublicUrl(url);
  if (!path) return;
  try {
    await supabase.storage.from(BUCKET).remove([path]);
  } catch (e) {
    console.warn('Could not remove old image:', e);
  }
}

export async function removeStorageFolder(id) {
  try {
    const { data } = await supabase.storage.from(BUCKET).list(id);
    if (data && data.length) {
      await supabase.storage.from(BUCKET).remove(data.map((f) => `${id}/${f.name}`));
    }
  } catch (e) {
    console.warn('Could not clean up institution images:', e);
  }
}
