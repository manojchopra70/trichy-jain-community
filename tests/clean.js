// node tests/clean.js old.xlsx cleaned.xlsx
import XLSX from 'xlsx';
import { readWorkbook, toWorkbook } from '../docs/convert.js';
const r = readWorkbook(XLSX, XLSX.readFile(process.argv[2]));
const people = r.families.flatMap(f => f.data.members);
console.log(r.sheet, r.families.length, 'families', people.length, 'people', r.issues.length, 'issues');
console.log('missing', Object.fromEntries(Object.keys(people[0]).map(k => [k, people.filter(p => !p[k]).length])));
XLSX.writeFile(toWorkbook(XLSX, r.families, r.issues), process.argv[3], { compression: true });
const again = readWorkbook(XLSX, XLSX.readFile(process.argv[3]));
console.log('reads back identically:', JSON.stringify(again.families.map(f => f.data)) === JSON.stringify(r.families.map(f => f.data)));
if (process.argv[4]) { console.log(r.issues.map(i => JSON.stringify(i)).join('\n')); console.log(people.filter((_, i) => i % 37 === 0).map(p => JSON.stringify(p)).join('\n')); console.log(JSON.stringify(r.families[1], null, 1).slice(0, 1500)); }
