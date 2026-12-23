// The senior-most man is the head of the family and comes first in the list.
const adult = (dob, today = new Date()) => dob <= `${today.getFullYear() - 18}${today.toLocaleDateString('en-CA').slice(4)}`;

// Only dates of birth can decide. A man without one keeps his place as head until the dates show somebody older.
export function seniorMan(members) {
  const men = members.filter(m => m.gender === 'Male'), dated = men.filter(m => m.dob && adult(m.dob));
  const oldest = dated.reduce((a, b) => (!a || b.dob < a.dob ? b : a), null);
  const first = members[0];
  if (first?.gender === 'Male' && (!first.dob || !oldest || first.dob <= oldest.dob)) return first;
  return oldest ?? first;
}
export function headFirst(members) {
  const head = seniorMan(members);
  return head === members[0] ? members : [head, ...members.filter(m => m !== head)];
}
