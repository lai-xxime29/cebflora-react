import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, ChevronLeft, ChevronRight, Landmark, Mail, ShieldCheck, User } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { CARD_FIELDS, monthYear } from '../lib/plants';
import useBookmarks from '../lib/useBookmarks';
import usePageTitle from '../lib/usePageTitle';
import PlantCard from '../components/PlantCard';
import '../styles/plants.css';
import '../styles/style.css';
import '../styles/dashboard.css';
import '../styles/curator.css';      // shared look: header, Details box, cards
import '../styles/userprofile.css';  // the bookmarks box
import '../styles/account.css';    // editing, security section, delete dialog

// The signed-in person's OWN profile (route: /profile). Same layout as the curator / member
// profiles, for every role. Editable: the About text (Introduction tab) and the profile photo
// (camera icon on the photo: choose, crop, save or remove).
// Recent activity is shown here, built from what this person has bookmarked, published,
// verified, and from an approved curator application.

const PREVIEW_COUNT = 6;
const ACTIVITY_COUNT = 5;
const MAX_ABOUT = 500;

// Column on the `profiles` table that holds the About text (see profile_setup.sql).
const ABOUT_COLUMN = 'about';
// Database function that deletes the signed-in user's account (see profile_setup.sql).
const DELETE_ACCOUNT_RPC = 'delete_my_account';
const CONFIRM_WORD = 'DELETE';

// Profile photo. Files go to a PUBLIC Storage bucket, one folder per user: <user id>/avatar-<time>.jpg
// and the public URL is saved in profiles.avatar_url.
const AVATAR_BUCKET = 'avatars';
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_PICK_BYTES = 10 * 1024 * 1024; // largest file a person may pick (it is cropped and shrunk before upload)
const AVATAR_SIZE = 512;                 // saved photo is a square of at most 512 x 512 px
const CROP_VIEW = 240;                   // side of the square crop area on screen, in CSS px (keep in sync with account.css)
const MAX_ZOOM = 3;

const fmtDate = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '';

// Same check the Community page uses, so a bad avatar value never shows a broken image.
const hasImage = (url) => Boolean(url) && /^(https?:|\/|data:)/.test(String(url));

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the image'));
    img.src = src;
  });
}

// Crop maths. `nat` is the picked image's natural size { w, h }. At zoom 1 the image just covers the
// square crop area; `pos` is how far the image centre sits from the crop centre, in screen px.
const cropScale = (nat, zoom) => (CROP_VIEW / Math.min(nat.w, nat.h)) * zoom;

function clampPos(pos, nat, zoom) {
  const scale = cropScale(nat, zoom);
  const maxX = Math.max(0, (nat.w * scale - CROP_VIEW) / 2);
  const maxY = Math.max(0, (nat.h * scale - CROP_VIEW) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, pos.x)),
    y: Math.min(maxY, Math.max(-maxY, pos.y)),
  };
}

// Draws the chosen square (sx, sy, side) of the image onto a canvas and returns it as a JPEG Blob.
function renderCrop(img, sx, sy, side, out) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    if (!ctx) { reject(new Error('Canvas is not available')); return; }
    ctx.fillStyle = '#ffffff'; // transparent PNG / GIF areas become white in a JPEG
    ctx.fillRect(0, 0, out, out);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))),
      'image/jpeg',
      0.88,
    );
  });
}

// Storage path of one of OUR avatar files, taken from its public URL (null for any other image).
function avatarPathOf(url, uid) {
  if (typeof url !== 'string' || !uid) return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const at = url.indexOf(marker);
  if (at === -1) return null;
  try {
    const path = decodeURIComponent(url.slice(at + marker.length).split('?')[0]);
    return path.startsWith(`${uid}/`) ? path : null; // only ever touch this user's own folder
  } catch {
    return null;
  }
}

const nameOf = (plant) => plant?.scientific_name || plant?.local_name || 'a plant';

// Verified-curator badge (the supplied SVG, without its white background square).
function VerifiedIcon() {
  return (
    <svg viewBox="0.4 0 206.2 206.2" aria-hidden="true" focusable="false">
      <circle cx="103.5" cy="103.1" r="103.1" fill="#669933" />
      <g fill="#fff">
        <path d="M 81.7 123.9 C 79.1 121.4 76.1 119 72.4 117 C 49.2 104.2 42.9 102.6 34.4 82.6 C 25.9 62.6 16.6 64 16.6 64 C 16.6 64 47.7 52.7 68.1 65 C 77 70.4 82.8 78.9 86.4 87.6 C 85 94 83.9 100.4 83.1 106.9 C 74.8 96.8 60.5 81.2 49.2 77.1 C 49.2 77.1 70.9 92.6 82.8 109.8 C 82.3 114.6 81.9 119.3 81.7 123.9 Z M 81.7 123.9 " />
        <path d="M 92.2 205.8 C 92.2 205.8 84.5 165 116.8 138.8 C 149 112.6 158.3 108.4 165.9 75.3 C 173.6 42.1 188.3 41.7 188.3 41.7 C 188.3 41.7 137.2 32.8 109.1 57.4 C 81 82 82 127.6 89 142 C 89 142 116.8 85.2 141.7 70.8 C 141.7 70.8 100.8 112.6 93.1 146.8 C 85.5 180.9 89.5 193.4 92.2 205.8 Z M 92.2 205.8 " />
        <path d="M 83.6 164.6 C 83.6 164.6 82.7 153 72 148.3 C 61.4 143.6 58.6 143.2 54.1 134.8 C 49.7 126.4 45.7 127.4 45.7 127.4 C 45.7 127.4 58.8 121.2 68.2 125.8 C 77.6 130.4 80.6 142.8 79.8 147.2 C 79.8 147.2 68.1 133.9 60.4 131.8 C 60.4 131.8 74.4 140.1 79 148.8 C 83.6 157.4 83.4 161.1 83.6 164.6 Z M 83.6 164.6 " />
      </g>
    </svg>
  );
}

// Sky, cloud and hill shown when there is no photo.
function DefaultAvatar({ gradId = 'mpSky' }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b6dff9" />
          <stop offset="1" stopColor="#f1f9fe" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${gradId})`} />
      <g fill="#fff">
        <circle cx="30" cy="27" r="9" />
        <circle cx="43" cy="21" r="12" />
        <circle cx="56" cy="28" r="9" />
        <rect x="29" y="27" width="28" height="10" rx="5" />
      </g>
      <ellipse cx="64" cy="96" rx="74" ry="38" fill="#9db300" />
      <ellipse cx="18" cy="104" rx="62" ry="26" fill="#7e9500" />
    </svg>
  );
}

export default function Profile() {
  usePageTitle('CebFlora — My Profile');
  const { profile, refreshProfile } = useAuth(); // refreshProfile is optional (keeps the topbar photo in sync)
  const navigate = useNavigate();
  const uid = profile?.id;

  const { ids: savedIds, toggle } = useBookmarks();

  const [member, setMember] = useState(null);
  const [application, setApplication] = useState(null); // latest approved curator_applications row
  const [hasPending, setHasPending] = useState(false);   // a curator application is waiting for review
  const [bookmarks, setBookmarks] = useState([]);       // [{ at, plant }]
  const [published, setPublished] = useState([]);
  const [verifiedRows, setVerifiedRows] = useState([]);
  const [bookmarksFailed, setBookmarksFailed] = useState(false);
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [page, setPage] = useState(1);           // bookmarks page (PREVIEW_COUNT plants each)
  const [tab, setTab] = useState('intro'); // intro | about

  // editing the About text
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState(null); // { type: 'ok' | 'error', text }

  // profile photo (edit dialog: choose -> crop -> save, or remove)
  const fileRef = useRef(null);
  const dragRef = useRef(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(''); // '' | 'upload' | 'remove'
  const [photoMsg, setPhotoMsg] = useState(null); // { type: 'ok' | 'error', text } shown under the name
  const [photoError, setPhotoError] = useState(''); // error shown inside the dialog
  const [cropSrc, setCropSrc] = useState(null);   // object URL of the picked image
  const [cropNat, setCropNat] = useState(null);   // { w, h } natural size of the picked image
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  // security
  const [busy, setBusy] = useState(''); // '' | 'logout'
  const [secError, setSecError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    setState('loading');
    setPage(1);
    setTab('intro');
    setBookmarksFailed(false);
    setHasPending(false);
    setEditing(false);
    setSaveMsg(null);
    setPhotoMsg(null);

    (async () => {
      const [prof, saved, made, checked, app, pend] = await Promise.all([
        // select('*') so a missing About column never breaks the page
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
        supabase
          .from('bookmarks')
          .select(`created_at, plants!inner(${CARD_FIELDS}, status)`)
          .eq('user_id', uid)
          .eq('plants.status', 'published')
          .order('created_at', { ascending: false }),
        supabase
          .from('plants')
          .select('id, scientific_name, created_at, updated_at')
          .eq('created_by', uid)
          .eq('status', 'published')
          .order('created_at', { ascending: false }),
        supabase
          .from('plants')
          .select('id, scientific_name, verified_at')
          .eq('verified_by', uid)
          .order('verified_at', { ascending: false }),
        supabase
          .from('curator_applications')
          .select('affiliation, status, reviewed_at')
          .eq('user_id', uid)
          .eq('status', 'approved')
          .order('reviewed_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        // a pending (not yet reviewed) curator application, if any
        supabase
          .from('curator_applications')
          .select('id')
          .eq('user_id', uid)
          .eq('status', 'pending')
          .limit(1)
          .maybeSingle(),
      ]);
      if (cancelled) return;

      if (prof.error) { console.error(prof.error); setState('error'); return; }
      if (!prof.data) { setState('missing'); return; }

      // Everything else is optional: a failed query only leaves that part empty.
      if (app.error) console.error(app.error);
      if (pend.error) console.error(pend.error);
      if (made.error) console.error(made.error);
      if (checked.error) console.error(checked.error);
      if (saved.error) {
        console.error(saved.error);
        setBookmarksFailed(true);
        setBookmarks([]);
      } else {
        setBookmarks(
          (saved.data ?? [])
            .filter((r) => r.plants)
            .map((r) => ({ at: r.created_at, plant: r.plants })),
        );
      }

      setMember(prof.data);
      setApplication(app.data ?? null);
      setHasPending(Boolean(pend.data));
      setPublished(made.data ?? []);
      setVerifiedRows(checked.data ?? []);
      setState('ready');
    })();

    return () => { cancelled = true; };
  }, [uid, profile?.role]); // reloads when an admin changes this person's role

  // follows the live bookmark state, so a removed bookmark disappears right away
  const items = useMemo(
    () => bookmarks.map((b) => b.plant).filter((p) => savedIds.has(p.id)),
    [bookmarks, savedIds],
  );
  const pageCount = Math.max(1, Math.ceil(items.length / PREVIEW_COUNT));
  const safePage = Math.min(page, pageCount); // stays valid when a bookmark is removed
  const rows = useMemo(
    () => items.slice((safePage - 1) * PREVIEW_COUNT, safePage * PREVIEW_COUNT),
    [items, safePage],
  );

  const activity = useMemo(() => {
    const events = [];
    bookmarks.forEach(({ at, plant }) => {
      if (at) events.push({ at, text: `Bookmarked ${nameOf(plant)}` });
    });
    published.forEach((p) => {
      events.push({ at: p.created_at, text: `Published ${nameOf(p)}` });
      const edited = new Date(p.updated_at) - new Date(p.created_at) > 24 * 60 * 60 * 1000;
      if (edited) events.push({ at: p.updated_at, text: `Updated ${nameOf(p)}` });
    });
    verifiedRows.forEach((p) => {
      if (p.verified_at) events.push({ at: p.verified_at, text: `Verified ${nameOf(p)}` });
    });
    if (member?.role === 'curator' && application?.reviewed_at) {
      events.push({ at: application.reviewed_at, text: 'Curator application approved' });
    }
    return events
      .filter((e) => e.at)
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .slice(0, ACTIVITY_COUNT);
  }, [bookmarks, published, verifiedRows, application, member?.role]);

  // Escape closes the delete dialog (unless a delete is running)
  useEffect(() => {
    if (!confirmOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !deleting) {
        setConfirmOpen(false);
        setConfirmText('');
        setDeleteError('');
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirmOpen, deleting]);

  // frees the picked image's object URL when it is replaced, cleared or the page closes
  useEffect(() => {
    if (!cropSrc) return undefined;
    return () => URL.revokeObjectURL(cropSrc);
  }, [cropSrc]);

  // Escape closes the photo dialog (unless a save is running)
  useEffect(() => {
    if (!photoOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !photoBusy) {
        setPhotoOpen(false);
        setCropSrc(null);
        setCropNat(null);
        setPhotoError('');
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [photoOpen, photoBusy]);

  const startEdit = () => {
    setDraft(typeof member[ABOUT_COLUMN] === 'string' ? member[ABOUT_COLUMN] : '');
    setSaveMsg(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setSaveMsg(null);
  };

  const saveAbout = async () => {
    setSaving(true);
    setSaveMsg(null);
    const { data, error } = await supabase
      .from('profiles')
      .update({ [ABOUT_COLUMN]: draft.trim() || null })
      .eq('id', uid)
      .select(ABOUT_COLUMN);
    setSaving(false);
    // no row back means the database did not accept the change (e.g. a permissions rule)
    if (error || !data || data.length === 0) {
      if (error) console.error(error);
      setSaveMsg({ type: 'error', text: 'Your changes couldn’t be saved. Please try again.' });
      return;
    }
    setMember((m) => ({ ...m, [ABOUT_COLUMN]: data[0][ABOUT_COLUMN] }));
    setEditing(false);
    setSaveMsg({ type: 'ok', text: 'Saved.' });
  };

  // ----- profile photo -----
  const syncTopbar = () => {
    if (typeof refreshProfile !== 'function') return;
    try {
      Promise.resolve(refreshProfile()).catch((err) => console.error(err));
    } catch (err) {
      console.error(err);
    }
  };

  const openPhotoDialog = () => {
    setPhotoMsg(null);
    setPhotoError('');
    setCropSrc(null);
    setCropNat(null);
    setZoom(1);
    setPos({ x: 0, y: 0 });
    setPhotoOpen(true);
  };

  const closePhotoDialog = () => {
    if (photoBusy) return;
    setPhotoOpen(false);
    setCropSrc(null);
    setCropNat(null);
    setPhotoError('');
  };

  const pickFile = () => {
    if (photoBusy) return;
    if (fileRef.current) fileRef.current.click();
  };

  const onPhotoPicked = async (e) => {
    const input = e.target;
    const file = input.files && input.files[0];
    input.value = ''; // so picking the same file again still fires onChange
    if (!file || photoBusy) return;

    setPhotoError('');
    if (!AVATAR_TYPES.includes(file.type)) {
      setPhotoError('Please choose a JPG, PNG, WebP or GIF image.');
      return;
    }
    if (file.size > MAX_PICK_BYTES) {
      setPhotoError('That image is too large. Please choose one under 10 MB.');
      return;
    }

    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      if (!img.naturalWidth || !img.naturalHeight) throw new Error('Image has no size');
      setCropNat({ w: img.naturalWidth, h: img.naturalHeight });
      setZoom(1);
      setPos({ x: 0, y: 0 });
      setCropSrc(url);
    } catch (err) {
      console.error(err);
      URL.revokeObjectURL(url);
      setPhotoError('We couldn’t read that image. Please try a different file.');
    }
  };

  const onZoom = (e) => {
    if (!cropNat) return;
    const next = Math.min(MAX_ZOOM, Math.max(1, Number(e.target.value) || 1));
    const ratio = next / zoom; // keeps the same part of the picture in the middle while zooming
    setZoom(next);
    setPos((p) => clampPos({ x: p.x * ratio, y: p.y * ratio }, cropNat, next));
  };

  const onStageDown = (e) => {
    if (photoBusy || !cropNat) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not supported: dragging still works inside the box */ }
    dragRef.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
  };

  const onStageMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId || !cropNat) return;
    setPos(clampPos({ x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) }, cropNat, zoom));
  };

  const onStageUp = (e) => {
    if (dragRef.current && dragRef.current.id === e.pointerId) dragRef.current = null;
  };

  const onStageKey = (e) => {
    if (photoBusy || !cropNat) return;
    const step = 12;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;
    e.preventDefault();
    setPos((p) => clampPos({ x: p.x + dx, y: p.y + dy }, cropNat, zoom));
  };

  const savePhoto = async () => {
    if (photoBusy || !cropSrc || !cropNat) return;
    const oldUrl = member?.avatar_url;
    let uploadedPath = null;
    setPhotoError('');
    setPhotoBusy('upload');
    try {
      const img = await loadImage(cropSrc);
      const scale = cropScale(cropNat, zoom);
      const p = clampPos(pos, cropNat, zoom);
      const side = CROP_VIEW / scale; // side of the chosen square, in the image's own pixels
      const sx = Math.min(cropNat.w - side, Math.max(0, cropNat.w / 2 - p.x / scale - side / 2));
      const sy = Math.min(cropNat.h - side, Math.max(0, cropNat.h / 2 - p.y / scale - side / 2));
      const out = Math.max(1, Math.min(AVATAR_SIZE, Math.round(side)));
      const blob = await renderCrop(img, sx, sy, side, out);

      const path = `${uid}/avatar-${Date.now()}.jpg`;
      const { error: upError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
      if (upError) throw upError;
      uploadedPath = path;

      const { data: pub } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
      const { data, error } = await supabase
        .from('profiles')
        .update({ avatar_url: pub.publicUrl })
        .eq('id', uid)
        .select('avatar_url');
      // no row back means the database did not accept the change (e.g. a permissions rule)
      if (error || !data || data.length === 0) throw error || new Error('Profile was not updated');

      setMember((m) => ({ ...m, avatar_url: data[0].avatar_url }));
      setPhotoMsg({ type: 'ok', text: 'Profile photo updated.' });
      setPhotoOpen(false);
      setCropSrc(null);
      setCropNat(null);
      syncTopbar();

      // tidy up the previous photo (best effort, never blocks the update)
      const oldPath = avatarPathOf(oldUrl, uid);
      if (oldPath && oldPath !== path) {
        supabase.storage.from(AVATAR_BUCKET).remove([oldPath]).then(({ error: rmError }) => {
          if (rmError) console.error(rmError);
        });
      }
    } catch (err) {
      console.error(err);
      if (uploadedPath) {
        // the file went up but the profile was not updated: do not leave an orphan behind
        supabase.storage.from(AVATAR_BUCKET).remove([uploadedPath]).catch((rmErr) => console.error(rmErr));
      }
      setPhotoError('Your photo couldn’t be saved. Please try again.');
    } finally {
      setPhotoBusy('');
    }
  };

  const removePhoto = async () => {
    if (photoBusy || !hasImage(member?.avatar_url)) return;
    const oldUrl = member.avatar_url;
    setPhotoError('');
    setPhotoBusy('remove');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({ avatar_url: null })
        .eq('id', uid)
        .select('avatar_url');
      if (error || !data || data.length === 0) throw error || new Error('Profile was not updated');

      setMember((m) => ({ ...m, avatar_url: data[0].avatar_url }));
      setPhotoMsg({ type: 'ok', text: 'Profile photo removed.' });
      setPhotoOpen(false);
      setCropSrc(null);
      setCropNat(null);
      syncTopbar();

      const oldPath = avatarPathOf(oldUrl, uid);
      if (oldPath) {
        supabase.storage.from(AVATAR_BUCKET).remove([oldPath]).then(({ error: rmError }) => {
          if (rmError) console.error(rmError);
        });
      }
    } catch (err) {
      console.error(err);
      setPhotoError('Your photo couldn’t be removed. Please try again.');
    } finally {
      setPhotoBusy('');
    }
  };

  const logout = async () => {
    setBusy('logout');
    setSecError('');
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error(error);
      setSecError('Couldn’t log out. Please try again.');
      setBusy('');
      return;
    }
    navigate('/', { replace: true });
  };

  const closeConfirm = () => {
    if (deleting) return;
    setConfirmOpen(false);
    setConfirmText('');
    setDeleteError('');
  };

  const deleteAccount = async (e) => {
    e.preventDefault();
    if (confirmText.trim() !== CONFIRM_WORD) return;
    setDeleting(true);
    setDeleteError('');
    const { error } = await supabase.rpc(DELETE_ACCOUNT_RPC);
    if (error) {
      console.error(error);
      setDeleteError('Your account couldn’t be deleted. Please try again.');
      setDeleting(false);
      return;
    }
    await supabase.auth.signOut({ scope: 'local' });
    navigate('/', { replace: true });
  };

  if (!uid || state === 'loading') {
    return (
      <div className="curator up mp" role="status" aria-live="polite">
        <span className="cp-sr">Loading profile…</span>
        <div className="cp-sk up-sk-hero" aria-hidden="true" />
        <div className="cp-sk up-sk-block" aria-hidden="true" />
      </div>
    );
  }

  if (state !== 'ready') {
    return (
      <>
        <button type="button" className="circle-btn" aria-label="Go back" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} />
        </button>
        <p className="muted-note" style={{ marginTop: 24 }}>
          Something went wrong loading your profile. Please try again.
        </p>
      </>
    );
  }

  const name = member.full_name || 'Unnamed member';
  // a demoted user is no longer verified, even if an old approved application exists
  const isVerifiedCurator = member.role === 'curator';
  const affiliation = isVerifiedCurator ? application?.affiliation : null;
  const count = items.length;
  const roleLabel = member.role ? member.role.charAt(0).toUpperCase() + member.role.slice(1) : 'None';
  const aboutText = typeof member[ABOUT_COLUMN] === 'string' ? member[ABOUT_COLUMN].trim() : '';

  // where the picked image sits inside the crop area
  const cropShown = cropNat ? cropScale(cropNat, zoom) : 1;
  const cropW = cropNat ? cropNat.w * cropShown : 0;
  const cropH = cropNat ? cropNat.h * cropShown : 0;

  return (
    <div className="curator up mp">

      {/* ---------- header and details ---------- */}
      <section className="cp-card cp-hero" aria-label="Your profile">
        <header className="cp-top">
          <div className="cp-avatar">
            {hasImage(member.avatar_url) ? <img src={member.avatar_url} alt="" /> : <DefaultAvatar />}
            <button
              type="button"
              className="mp-avatar-btn"
              onClick={openPhotoDialog}
              aria-label="Change profile photo"
              aria-haspopup="dialog"
              title="Change profile photo"
            >
              <Camera aria-hidden="true" strokeWidth={2} />
            </button>
          </div>

          <div className="cp-header-info">
            <div className="cp-name-row">
              <h1>{name}</h1>
              {isVerifiedCurator && (
                <span className="cp-badge" role="img" aria-label="Verified curator" title="Verified curator">
                  <VerifiedIcon />
                </span>
              )}
            </div>
            <p className="cp-subtitle">Member since {monthYear(member.created_at)}</p>
            {photoMsg && (
              <p className={`mp-save-note ${photoMsg.type}`} role={photoMsg.type === 'error' ? 'alert' : 'status'}>
                {photoMsg.text}
              </p>
            )}
          </div>
        </header>

        <div className="cp-details">
          <div className="cp-details-nav">
            <h2 className="cp-details-title">Details</h2>
            <div className="cp-tabs" role="tablist" aria-label="Profile details">
              <button
                type="button"
                role="tab"
                id="cp-tab-intro"
                aria-selected={tab === 'intro'}
                aria-controls="cp-panel"
                className={`cp-tab${tab === 'intro' ? ' active' : ''}`}
                onClick={() => setTab('intro')}
              >
                Introduction
              </button>
              <button
                type="button"
                role="tab"
                id="cp-tab-about"
                aria-selected={tab === 'about'}
                aria-controls="cp-panel"
                className={`cp-tab${tab === 'about' ? ' active' : ''}`}
                onClick={() => setTab('about')}
              >
                About User
              </button>
            </div>
          </div>

          <div className="cp-panel" id="cp-panel" role="tabpanel" aria-labelledby={`cp-tab-${tab}`} key={tab}>
            {tab === 'intro' ? (
              <>
                <div className="mp-panel-head">
                  <h3 className="cp-panel-title">About</h3>
                  {!editing && (
                    <button type="button" className="mp-edit-btn" onClick={startEdit}>Edit</button>
                  )}
                </div>

                {editing ? (
                  <>
                    <label className="cp-sr" htmlFor="mp-about">About you</label>
                    <textarea
                      id="mp-about"
                      className="mp-textarea"
                      rows={5}
                      maxLength={MAX_ABOUT}
                      value={draft}
                      placeholder="Write a short introduction about yourself."
                      onChange={(e) => setDraft(e.target.value)}
                      disabled={saving}
                      autoFocus
                    />
                    <div className="mp-edit-foot">
                      <span className="mp-count" aria-live="polite">{draft.length}/{MAX_ABOUT}</span>
                      <div className="mp-btn-row">
                        <button type="button" className="mp-edit-btn" onClick={cancelEdit} disabled={saving}>
                          Cancel
                        </button>
                        <button type="button" className="mp-edit-btn mp-edit-solid" onClick={saveAbout} disabled={saving}>
                          {saving ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className={`mp-about${aboutText ? '' : ' empty-text'}`}>
                    {aboutText || 'You haven’t written an introduction yet.'}
                  </p>
                )}

                {saveMsg && (
                  <p className={`mp-save-note ${saveMsg.type}`} role={saveMsg.type === 'error' ? 'alert' : 'status'}>
                    {saveMsg.text}
                  </p>
                )}
              </>
            ) : (
              <ul className="cp-facts">
                <li>
                  <Landmark aria-hidden="true" strokeWidth={1.75} />
                  <span>Affiliation: {affiliation || 'None'}</span>
                </li>
                <li>
                  <User aria-hidden="true" strokeWidth={1.75} />
                  <span>Role: {roleLabel}</span>
                </li>
                <li>
                  <ShieldCheck aria-hidden="true" strokeWidth={1.75} />
                  <span>Verified by Platform on: {(isVerifiedCurator && fmtDate(application?.reviewed_at)) || 'None'}</span>
                </li>
                <li>
                  <Mail aria-hidden="true" strokeWidth={1.75} />
                  {member.email
                    ? <a href={`mailto:${member.email}`}>{member.email}</a>
                    : <span>None</span>}
                </li>
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* ---------- bookmarked plants / recent activity ---------- */}
      <div className="cp-bottom-row">
        <section className="cp-card cp-records up-bookmarks" aria-labelledby="mp-bm-title">
          <div className="cp-records-head">
            <h2 className="cp-card-title" id="mp-bm-title">Bookmarked Plants</h2>
            {!bookmarksFailed && (
              <span className="cp-pill">
                {count} {count === 1 ? 'specimen' : 'specimens'}
              </span>
            )}
          </div>

          {bookmarksFailed ? (
            <p className="empty-text up-msg">Your bookmarked plants couldn’t be loaded right now.</p>
          ) : count === 0 ? (
            <p className="empty-text up-msg">You haven’t bookmarked any plants yet.</p>
          ) : (
            <div className="up-grid">
              <div className="plant-grid">
                {rows.map((p) => (
                  <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
                ))}
              </div>
            </div>
          )}

          {!bookmarksFailed && count > PREVIEW_COUNT && (
            <nav className="mp-pager" aria-label="Bookmarked plants pages">
              <button
                type="button"
                className="mp-pager-btn"
                onClick={() => setPage(safePage - 1)}
                disabled={safePage <= 1}
                aria-label="Previous page"
              >
                <ChevronLeft aria-hidden="true" size={16} />
              </button>
              <span className="mp-pager-info" aria-live="polite">Page {safePage} of {pageCount}</span>
              <button
                type="button"
                className="mp-pager-btn"
                onClick={() => setPage(safePage + 1)}
                disabled={safePage >= pageCount}
                aria-label="Next page"
              >
                <ChevronRight aria-hidden="true" size={16} />
              </button>
            </nav>
          )}
        </section>

        <section className="cp-card cp-activity" aria-labelledby="mp-activity-title">
          <h2 className="cp-card-title" id="mp-activity-title">Recent Activity</h2>
          {activity.length === 0 ? (
            <p className="empty-text cp-empty">No activity yet.</p>
          ) : (
            <ul className="cp-timeline">
              {activity.map((a) => (
                <li key={`${a.at}-${a.text}`}>
                  <span>{a.text}</span>
                  <time dateTime={a.at}>{fmtDate(a.at)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ---------- apply to become a curator (hidden for curators) ---------- */}
      {!isVerifiedCurator && (
        <section className="mp-security" aria-labelledby="mp-apply-title">
          <div className="cp-card mp-apply-card">
            <div className="mp-security-row">
              <div>
                <h3 id="mp-apply-title">Become a Curator</h3>
                <p>{hasPending
                    ? 'Your application is under review.'
                    : 'Share your plant expertise by applying to become a verified curator.'}</p>
              </div>
              <button
                type="button"
                className="mp-outline"
                onClick={() => navigate('/apply-curator')}
                disabled={hasPending}
                aria-disabled={hasPending}
              >
                {hasPending ? 'Pending' : 'Apply as Curator'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ---------- security ---------- */}
      <section className="mp-security" aria-labelledby="mp-security-title">
        <h2 className="mp-heading" id="mp-security-title">Security</h2>
        <div className="mp-security-card">
          {secError && <p className="mp-notice error" role="alert">{secError}</p>}

          <div className="mp-security-row">
            <div>
              <h3>Change Password</h3>
              <p>Make sure your new password is different from your previous passwords.</p>
            </div>
            <button type="button" className="mp-outline" onClick={() => {
              try {
                sessionStorage.setItem('password_reset_origin', 'account');
                sessionStorage.setItem('reset_from_account', '1');
              } catch { /* ignore */ }
              navigate('/forgot-password');
            }}>
              Change Password
            </button>
          </div>

          <div className="mp-security-row">
            <div>
              <h3>Logout</h3>
              <p>End Session.</p>
            </div>
            <button type="button" className="mp-outline" onClick={logout} disabled={busy === 'logout'}>
              {busy === 'logout' ? 'Logging out…' : 'Logout'}
            </button>
          </div>

          <div className="mp-security-row">
            <div>
              <h3 className="mp-danger-title">Delete Account</h3>
              <p>Permanently deletes your profile, bookmarks and curator applications. This can’t be undone.</p>
            </div>
            <button type="button" className="mp-outline mp-danger" onClick={() => setConfirmOpen(true)}>
              Delete account
            </button>
          </div>
        </div>
      </section>

      {/* ---------- delete confirmation (rendered on <body> so it covers the whole screen) ---------- */}
      {confirmOpen && createPortal(
        <div
          className="mp-overlay"
          onMouseDown={(e) => { if (e.target === e.currentTarget) closeConfirm(); }}
        >
          <form className="mp-modal" role="dialog" aria-modal="true" aria-labelledby="mp-del-title" onSubmit={deleteAccount}>
            <h2 id="mp-del-title">Delete your account?</h2>
            <p>This permanently deletes your profile, bookmarks and curator applications. This can’t be undone.</p>
            {deleteError && <p className="mp-notice error" role="alert">{deleteError}</p>}
            <label htmlFor="mp-del-input">Type {CONFIRM_WORD} to confirm</label>
            <input
              id="mp-del-input"
              type="text"
              autoComplete="off"
              autoFocus
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              disabled={deleting}
            />
            <div className="mp-btn-row">
              <button type="button" className="mp-outline" onClick={closeConfirm} disabled={deleting}>
                Cancel
              </button>
              <button
                type="submit"
                className="mp-outline mp-danger-solid"
                disabled={deleting || confirmText.trim() !== CONFIRM_WORD}
              >
                {deleting ? 'Deleting…' : 'Delete account'}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      )}

      {/* ---------- profile photo: choose, crop, save / remove (rendered on <body>) ---------- */}
      <input
        ref={fileRef}
        type="file"
        accept={AVATAR_TYPES.join(',')}
        onChange={onPhotoPicked}
        hidden
      />
      {photoOpen && createPortal(
        <div
          className="mp-overlay"
          onMouseDown={(e) => { if (e.target === e.currentTarget) closePhotoDialog(); }}
        >
          <div className="mp-modal mp-photo-modal" role="dialog" aria-modal="true" aria-labelledby="mp-photo-title">
            <h2 id="mp-photo-title">Profile photo</h2>
            {photoError && <p className="mp-notice error" role="alert">{photoError}</p>}

            {cropSrc && cropNat ? (
              <>
                <div
                  className="mp-crop-stage"
                  tabIndex={0}
                  role="group"
                  aria-label="Crop area. Drag the photo, or use the arrow keys, to reposition it."
                  onPointerDown={onStageDown}
                  onPointerMove={onStageMove}
                  onPointerUp={onStageUp}
                  onPointerCancel={onStageUp}
                  onKeyDown={onStageKey}
                >
                  <img
                    src={cropSrc}
                    alt=""
                    draggable={false}
                    style={{
                      width: cropW,
                      height: cropH,
                      left: CROP_VIEW / 2 + pos.x - cropW / 2,
                      top: CROP_VIEW / 2 + pos.y - cropH / 2,
                    }}
                  />
                  <span className="mp-crop-mask" aria-hidden="true" />
                </div>
                <p className="mp-hint">Drag the photo to reposition it. Use the slider to zoom.</p>
                <div className="mp-zoom-row">
                  <label htmlFor="mp-zoom">Zoom</label>
                  <input
                    id="mp-zoom"
                    type="range"
                    min="1"
                    max={MAX_ZOOM}
                    step="0.01"
                    value={zoom}
                    onChange={onZoom}
                    disabled={Boolean(photoBusy)}
                  />
                </div>
                <div className="mp-btn-row">
                  <button type="button" className="mp-outline" onClick={closePhotoDialog} disabled={Boolean(photoBusy)}>
                    Cancel
                  </button>
                  <button type="button" className="mp-outline" onClick={pickFile} disabled={Boolean(photoBusy)}>
                    Choose another
                  </button>
                  <button type="button" className="mp-outline mp-primary" onClick={savePhoto} disabled={Boolean(photoBusy)}>
                    {photoBusy === 'upload' ? 'Saving…' : 'Save photo'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mp-photo-preview">
                  {hasImage(member.avatar_url)
                    ? <img src={member.avatar_url} alt="" />
                    : <DefaultAvatar gradId="mpSkyDialog" />}
                </div>
                <p className="mp-hint">Choose a photo, then drag and zoom to crop it.</p>
                <div className="mp-btn-row">
                  <button type="button" className="mp-outline" onClick={closePhotoDialog} disabled={Boolean(photoBusy)}>
                    Close
                  </button>
                  {hasImage(member.avatar_url) && (
                    <button type="button" className="mp-outline mp-danger" onClick={removePhoto} disabled={Boolean(photoBusy)}>
                      {photoBusy === 'remove' ? 'Removing…' : 'Remove photo'}
                    </button>
                  )}
                  <button type="button" className="mp-outline mp-primary" onClick={pickFile} disabled={Boolean(photoBusy)} autoFocus>
                    Choose photo
                  </button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}