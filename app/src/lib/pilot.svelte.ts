// Small shared state for the pilot screens: which pilot dialog is open, the draft the Review
// screen shows, the owner's "reviewed" marks (this browser only), and the .zip download.
import { toZip, zipName, type Bundle } from './bundle';

export type PilotDialog = 'welcome' | 'export' | 'import' | 'discard' | 'update' | 'changes' | null;
export type ReviewSource =
  | { kind: 'zip'; name: string }
  | { kind: 'draft'; name: string; uid: string; stamp: string }
  | { kind: 'mine'; name: string };

class Pilot {
  dialog = $state<PilotDialog>(null);
  /** The update dialog: the line to bring in (null: the draft's own). */
  line = $state<'stable' | 'candidate' | 'next' | null>(null);
  /** The font-updated banner was dismissed (once per sign-in). */
  updateDismissed = $state(false);
  /** A one-line note after an action ("Saved lg_gou to your draft…"), with an optional Undo. */
  toast = $state<{ text: string; undo?: boolean; copy?: string; onundo?: () => void; revert?: () => void } | null>(null);
  review = $state<{ bundle: Bundle; source: ReviewSource } | null>(null);

  /** `onundo`: what else the toast's Undo does (a rename goes back to the old name's page).
   *  `revert`: an Undo of its own, for something that isn't one of the Builder's undo steps (a review's picks). */
  say(text: string, o: { undo?: boolean; copy?: string; onundo?: () => void; revert?: () => void } = {}) {
    this.toast = { text, ...o };
  }
}
export const pilot = new Pilot();

const WELCOMED = 'jzp-pilot-welcomed';
export function welcomed(uid: string): boolean {
  try { return localStorage.getItem(`${WELCOMED}:${uid}`) === '1'; } catch { return true; }
}
export function markWelcomed(uid: string) {
  try { localStorage.setItem(`${WELCOMED}:${uid}`, '1'); } catch {}
}

const UPDATE_DISMISSED = 'jzp-update-dismissed';
/** Whether this tester put off the new-release banner for `release` with Not now (this browser). */
export function updateDismissedFor(uid: string, release: string): boolean {
  try { return localStorage.getItem(`${UPDATE_DISMISSED}:${uid}`) === release; } catch { return false; }
}
/** Not now on the font-update banner: hidden until the font changes again. */
export function dismissUpdate(uid: string | undefined, release: string) {
  pilot.updateDismissed = true;
  if (!uid) return;
  try { localStorage.setItem(`${UPDATE_DISMISSED}:${uid}`, release); } catch {}
}

const REVIEWED = 'jzp-reviewed';
/** uid -> {stamp of the draft reviewed, when}. */
export function reviewedMarks(): Record<string, { stamp: string; at: string }> {
  try { return JSON.parse(localStorage.getItem(REVIEWED) ?? '{}'); } catch { return {}; }
}
export function markReviewed(uid: string, stamp: string) {
  try { localStorage.setItem(REVIEWED, JSON.stringify({ ...reviewedMarks(), [uid]: { stamp, at: new Date().toISOString() } })); } catch {}
}

export function downloadZip(b: Bundle) {
  const blob = new Blob([toZip(b) as BlobPart], { type: 'application/zip' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = zipName(b);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** "18 Oct" */
export const day = (iso: string | Date | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
/** A font the way a tester knows it: its version ("3.200"), else its date ("the font of 19 Oct"). */
export const fontName = (v: { line?: string; version?: string | null; date?: string | null } | null | undefined) =>
  v?.line === 'next' ? `Next${v.date ? ` of ${day(v.date)}` : ''}` : v?.version ? v.version : v?.date ? `the font of ${day(v.date)}` : 'the font';
/** The font a draft started from, by its date with the release after it: "the font of 21 Oct (3.200)".
 *  The date tells two fonts apart when the files changed without a new release. */
export const fontOf = (v: { line?: string; version?: string | null; date?: string | null } | null | undefined) =>
  v?.line === 'next' ? `Next of ${day(v.date) || 'a while ago'}` : v?.line === 'candidate' && v.version ? `the ${v.version} candidate${v.date ? ` of ${day(v.date)}` : ''}`
    : v?.date ? `the font of ${day(v.date)}${v.version ? ` (${v.version})` : ''}` : v?.version ?? 'the font';
export const hhmm = (iso: string | Date | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
