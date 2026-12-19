// One place that answers "what happens next, and whose turn is it?" for every status.
// Used by the board cards and the item page so both always agree.
export const STAGES = ['Request', 'Editing', 'Review', 'Approved', 'Posted'];
const STAGE = { requested: 0, draft: 1, changes_needed: 1, in_review: 2, approved: 3, ready: 3, scheduled: 3, posted: 4, archived: 4 };
export const stageOf = (status) => STAGE[status] ?? 0;

export function nextStep(status, role) {
  const cm = role === 'content_manager';
  const ap = role === 'approver';
  switch (status) {
    case 'requested': return { turn: 'editor', title: 'Next: an editor starts on this', action: cm ? 'start' : null };
    case 'draft': return { turn: 'editor', title: 'Next: upload the video for review', action: cm ? 'upload' : null };
    case 'changes_needed': return { turn: 'editor', title: 'Next: make the changes and upload a new version', action: cm ? 'upload' : null };
    case 'in_review': return { turn: 'approver', title: 'Next: an approver watches and decides', action: ap ? 'decide' : null };
    case 'approved':
    case 'ready': return cm
      ? { turn: 'editor', title: 'Approved. Next: schedule it or post it yourself', action: 'publish' }
      : { turn: 'editor', title: 'Approved. Next: the Content Manager schedules it', action: ap ? 'suggest' : null };
    case 'scheduled': return { turn: null, title: 'Scheduled in Metricool', action: 'scheduled' };
    case 'posted': return { turn: null, title: 'Live. Archive it when you’re done with it', action: 'archive' };
    default: return { turn: null, title: 'Done and archived', action: null };
  }
}
