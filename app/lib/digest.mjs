// Subject and opening line for the 30-minute summary email.
// When something is waiting on the reader, say so first: "Greenlight: 1 post waiting on you".
export function digestWording(lines, since) {
  const waiting = lines.filter((l) => /^Waiting on you:/.test(l)).length;
  const n = lines.length;
  if (waiting > 0) {
    return {
      subject: `Greenlight: ${waiting} ${waiting === 1 ? 'post' : 'posts'} waiting on you`,
      opener: waiting === 1 ? 'Changes are made and a post is waiting on you.' : `Changes are made and ${waiting} posts are waiting on you.`,
    };
  }
  return {
    subject: `Greenlight: ${n} ${n === 1 ? 'update' : 'updates'} since ${since}`,
    opener: `${n} ${n === 1 ? 'thing changed' : 'things changed'} on the Greenlight board:`,
  };
}
