export const YEAR = 2027;
export const START = '2027-01-01';
export const DAYS = 365;
const MS_PER_DAY = 86400000;

// Store civil dates, not instants. Only the device's idea of "today" uses local time.
export function today(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
}

export function dateFor(start, day) {
  return new Date(Date.parse(start) + (day - 1) * MS_PER_DAY).toISOString().slice(0, 10);
}

export function dayFor(start, date) {
  return 1 + (Date.parse(date) - Date.parse(start)) / MS_PER_DAY;
}

export function season(day, start) {
  if (start === START) return '';
  if (/^Advent Reading\b/i.test(day.main_reading)) return 'Advent';
  return day.day_number === 87 ? 'Easter' : '';
}

export function dayStatus(number, current, complete) {
  if (complete.has(number)) return 'complete';
  if (number === current) return 'today';
  return number < current ? 'catchup' : 'upcoming';
}

// YouVersion book identifiers. Plan text remains separate from link targets.
const books = new Map(`
Genesis GEN|Exodus EXO|Leviticus LEV|Numbers NUM|Deuteronomy DEU|Joshua JOS|Judges JDG|Ruth RUT
1 Samuel 1SA|2 Samuel 2SA|1 Kings 1KI|2 Kings 2KI|1 Chronicles 1CH|2 Chronicles 2CH|Ezra EZR
Nehemiah NEH|Esther EST|Job JOB|Psalm PSA|Psalms PSA|Proverbs PRO|Ecclesiastes ECC|Song of Songs SNG
Song of Solomon SNG|Isaiah ISA|Jeremiah JER|Lamentations LAM|Ezekiel EZK|Daniel DAN|Hosea HOS
Joel JOL|Amos AMO|Obadiah OBA|Jonah JON|Micah MIC|Nahum NAM|Habakkuk HAB|Zephaniah ZEP
Haggai HAG|Zechariah ZEC|Malachi MAL|Matthew MAT|Mark MRK|Luke LUK|John JHN|Acts ACT|Romans ROM
1 Corinthians 1CO|2 Corinthians 2CO|Galatians GAL|Ephesians EPH|Philippians PHP|Colossians COL
1 Thessalonians 1TH|2 Thessalonians 2TH|1 Timothy 1TI|2 Timothy 2TI|Titus TIT|Philemon PHM
Hebrews HEB|James JAS|1 Peter 1PE|2 Peter 2PE|1 John 1JN|2 John 2JN|3 John 3JN|Jude JUD|Revelation REV
`.trim().split(/[|\n]/).map(entry => {
  const i = entry.lastIndexOf(' ');
  return [entry.slice(0, i), entry.slice(i + 1)];
}));

export function bibleLink(id) {
  return 'https://www.bible.com/bible/100/' + id + '.NASB1995';
}

function passage(book, chapter, first, last) {
  const base = books.get(book) + '.' + chapter;
  const label = book + (['JUD','OBA','PHM','2JN','3JN'].includes(books.get(book)) && !first ? '' : ' ' + chapter);
  if (!first) return { key: base, label, links: [{ label, url: bibleLink(base) }] };

  const verses = (a, b) => a === b ? String(a) : a + '-' + b;
  const links = [];
  // Bible.com returns 404 beyond 50 verses. Keep one checkbox for the assignment.
  for (let v = first; v <= last; v += 50) {
    const range = verses(v, Math.min(v + 49, last));
    links.push({ label: label + ':' + range, url: bibleLink(base + '.' + range) });
  }
  return { key: base + '.' + verses(first, last), label: label + ':' + verses(first, last), links };
}

export function expandReading(text) {
  if (!text?.trim()) return [];
  let book, chapter, afterVerse = false;
  const result = [];
  const input = text.trim().replace(/^Advent Reading \d+:\s*/i, '')
    .replace(/2\s*&\s*3 John/g, '2 John; 3 John');
  for (const part of input.split(/([;,]|\s+&\s+|\s+and\s+|\n+)/)) {
    if (!part.trim()) continue;
    if (/^(?:[;,&]|and)$/.test(part.trim())) {
      if (part !== ',') afterVerse = false;
      continue;
    }
    const token = part.trim().replace(/[–—]/g, '-').replace(/\s*-\s*/g, '-');
    const match = token.match(/^(?:(.+?)\s+)?(\d+)(?::(\d+))?(?:-(\d+))?$/);
    if (books.has(token)) {
      book = token;
      for (chapter = 1; chapter <= (book === 'Titus' ? 3 : 1); chapter++) {
        result.push(passage(book, chapter));
      }
      afterVerse = false;
      continue;
    }
    if (!match || !books.has(match[1] || book)) throw new Error('Unrecognized Scripture reference');
    book = match[1] || book;
    const continuation = afterVerse && !match[1] && !match[3];
    if (!continuation) chapter = Number(match[2]);
    const first = Number(continuation ? match[2] : match[3]);
    afterVerse = !!first;
    const last = Number(match[4] || first || chapter);
    if (last < (first || chapter) || last > 200 || chapter < 1) throw new Error('Invalid passage range');
    if (first) result.push(passage(book, chapter, first, last));
    else for (let c = chapter; c <= last; c++) result.push(passage(book, c));
  }
  return result;
}

export function preparePlan(rows) {
  if (rows.length !== DAYS) throw new Error('Expected 365 reading days');
  return rows.map((row, i) => {
    const main = expandReading(row.main_reading);
    const supplemental = expandReading(row.supplemental_reading);
    if (row.day_number !== i + 1 || !main.length) throw new Error('Missing reading day');
    const keys = [...new Set([...main, ...supplemental].map(p => p.key))];
    return { ...row, main, supplemental, keys };
  });
}

export function progressByDay(rows) {
  const saved = new Map();
  for (const {day_number: n, reading_key: key, completed} of rows) {
    if (!saved.has(n)) saved.set(n, new Set());
    if (completed === true) saved.get(n).add(key);
    else saved.get(n).delete(key);
  }
  return saved;
}

export function completedDays(plan, saved) {
  return new Set(plan.filter(day => day.keys.length &&
    day.keys.every(key => saved.get(day.day_number)?.has(key))).map(day => day.day_number));
}

export function percentage(count) {
  return Number((100 * count / DAYS).toFixed(1));
}
