// "See it as the GM": the Content Manager can look at Greenlight the way an Approver sees it.
// It only changes what pages show. Every action still runs as the real person, and the database
// refuses anything their real role can't do, so this can never approve a post.

/** @param {{id:string,name:string,role:string}|null} profile @param {string|undefined} mode */
export function viewAs(profile, mode) {
  if (!profile) return null;
  if (profile.role === 'content_manager' && mode === 'gm')
    return { ...profile, role: 'approver', realRole: 'content_manager', preview: true };
  return { ...profile, realRole: profile.role, preview: false };
}
