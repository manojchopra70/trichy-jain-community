// People who are no longer in a family: why, when and where. Their details are kept, not erased.
export const MISTAKE = 'Entered by mistake', SEPARATE = 'Living separately as another family';
const WHEN = 'Date (only the year is also all right)';
// reason: the questions asked for it. All are optional except the reason itself.
export const REASONS = {
  'Married and settled elsewhere': { left_date: 'Date of marriage', left_spouse: 'Married to (name and family)', left_place: 'Place of marriage', left_town: 'Town where they live now' },
  'Moved to another city': { left_date: WHEN, left_town: 'New city or town', left_note: 'Reason for moving (job, business, studies or other)' },
  'Passed away': { left_date: 'Date of death' },
  'Took diksha': { left_date: 'Date of diksha', left_place: 'Place of diksha', left_note: 'New name and sangh' },
  [SEPARATE]: { left_date: WHEN, left_town: 'New address or area' },
  'Other reason': { left_date: WHEN, left_note: 'Please write the reason' },
  [MISTAKE]: {},
};
export const LEFT_FIELDS = ['left_reason', 'left_date', 'left_spouse', 'left_place', 'left_town', 'left_note'];
export const partDate = v => (v ? v.split('-').reverse().join('-') : ''); // 1998, 03-1998 or 05-03-1998
export const details = m => [m.left_spouse && `Married to ${m.left_spouse}`, m.left_place && `Place: ${m.left_place}`, m.left_town && `Now in ${m.left_town}`, m.left_note].filter(Boolean).join('. ');
export const describe = m => [m.left_reason, partDate(m.left_date), details(m)].filter(Boolean).join('. ');

// Approved entries of all families, newest first.
export function pastPeople(households, { reason = '', text = '' } = {}) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return households.flatMap(h => (h.data?.removed ?? []).filter(m => m.left_reason !== MISTAKE).map(m => ({ m, h })))
    .filter(({ m }) => (!reason || m.left_reason === reason) && words.every(w => [m.name, m.surname, m.relative_name, describe(m)].join(' ').toLowerCase().includes(w)))
    .sort((a, b) => (b.m.left_date || '').localeCompare(a.m.left_date || ''));
}
