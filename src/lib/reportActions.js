import { supabase } from './supabaseClient'; // same client the Help & Safety popups use

const PROOF_BUCKET = 'report-proofs';
const CHUNK = 50; // keeps the request URL short when deleting many reports at once

/**
 * Deletes reports by id. Row Level Security decides what is allowed:
 * users/curators can delete their own reports, admins can delete any report.
 *
 * Resolves to { deleted, requested, proofWarning }.
 * Throws an Error with a readable message when nothing could be deleted.
 */
export async function deleteReports(ids) {
  const unique = Array.from(new Set((ids || []).filter(Boolean)));
  if (unique.length === 0) throw new Error('There are no reports to delete.');

  const deletedRows = [];
  for (let i = 0; i < unique.length; i += CHUNK) {
    const part = unique.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from('reports')
      .delete()
      .in('id', part)
      .select('id, proof_path');
    if (error) {
      if (deletedRows.length === 0) throw new Error(`Deleting failed: ${error.message}`);
      break; // some reports are already gone; report the partial result
    }
    deletedRows.push(...(data || []));
  }

  if (deletedRows.length === 0) {
    throw new Error(
      "Nothing was deleted. The report may already have been deleted by someone else (close and reopen this popup to refresh), or your account may not have permission to delete it. If it still fails, run supabase-report-delete.sql in the Supabase SQL editor."
    );
  }

  // Remove the proof files of the reports that were actually deleted.
  let proofWarning = '';
  const paths = deletedRows.map((r) => r.proof_path).filter(Boolean);
  if (paths.length > 0) {
    const { data, error } = await supabase.storage.from(PROOF_BUCKET).remove(paths);
    if (error || (data && data.length < paths.length)) {
      proofWarning = "Some proof files couldn't be removed from storage.";
    }
  }

  return { deleted: deletedRows.length, requested: unique.length, proofWarning };
}
