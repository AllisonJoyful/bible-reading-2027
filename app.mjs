import {
  DAYS, START, today, dateFor, dayFor, season, dayStatus, preparePlan,
  progressByDay, completedDays, percentage
} from './plan.mjs';
import { drawProgress } from './reveal.mjs';

const el = id => document.getElementById(id);
const node = (tag, text) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  return element;
};
const format = (date, options = { dateStyle: 'long' }) =>
  new Date(date).toLocaleDateString('en-US', {timeZone: 'UTC', ...options});
const monthStart = iso => iso.slice(0, 7) + '-01';
const validDay = n => Number.isInteger(n) && n >= 1 && n <= DAYS;
const notice = text => { el('status').textContent = text; };

function theme(dark) {
  document.body.classList.toggle('dark', dark);
  el('theme-toggle').textContent = dark ? '☀ Light mode' : '☾ Dark mode';
}
theme((localStorage.getItem('joyful-2027-theme') || localStorage.getItem('theme') || 'dark') === 'dark');
el('theme-toggle').onclick = () => {
  const dark = !document.body.classList.contains('dark');
  localStorage.setItem('joyful-2027-theme', dark ? 'dark' : 'light');
  theme(dark);
};

export function startApp({store, signedIn, loginError, login, logout}) {
  let plan, start, current, month, saved, complete, visibleDate;
  let version = 0, refreshing = false, lastVisit = Promise.resolve();
  const pending = new Set();
  const picker = el('date-picker');
  const startInput = el('start-date');

  function screen(id) {
    for (const name of ['welcome', 'login', 'reader']) el(name).hidden = name !== id;
    notice('');
  }

  el('email-form').onsubmit = async event => {
    event.preventDefault();
    el('login-button').disabled = true;
    try {
      const {error} = await login(el('email').value.trim());
      if (error) throw error;
      notice('Check your email. Open the login link in this browser on this device.');
    } catch {
      notice('We couldn’t send the link. Check your address and try again in a moment.');
    } finally { el('login-button').disabled = false; }
  };
  el('sign-out').hidden = !signedIn;
  el('sign-out').onclick = async () => {
    try {
      await lastVisit;
      const {error} = await logout();
      if (error) throw error;
    } catch { notice('Couldn’t sign out. Please try again.'); }
  };

  function showWelcome() {
    screen('welcome');
    startInput.oninput = () => {
      el('date-info').textContent = startInput.value && startInput.validity.valid
        ? 'Day 365 will fall on ' + format(dateFor(startInput.value, DAYS)) + '.' : '';
    };
    startInput.oninput();
  }

  el('begin-form').onsubmit = async event => {
    event.preventDefault();
    const button = event.target.querySelector('button');
    button.disabled = true;
    startInput.disabled = true;
    try {
      const settings = await store.begin(startInput.value);
      await openPlan(settings);
    } catch { notice('We couldn’t open your plan. Please check your connection and try again.'); }
    finally { button.disabled = startInput.disabled = false; }
  };

  async function openPlan(settings) {
    const [rows, progress] = await Promise.all([store.plan(), signedIn ? store.progress() : []]);
    plan = preparePlan(rows);
    start = settings.start_date;
    picker.min = start;
    picker.max = dateFor(start, DAYS);
    saved = progressByDay(progress);
    el('seasons').hidden = start === START;
    el('guest-note').hidden = signedIn;
    el('overall-progress').hidden = !signedIn;
    screen('reader');
    renderDay(validDay(settings.last_viewed_day) ? settings.last_viewed_day : 1);
  }

  function readings(title, source, passages) {
    if (!passages.length) return;
    const section = node('section');
    section.append(node('h3', title));
    if (source !== passages[0].label || passages[0].links.length > 1) {
      const original = node('p', source);
      original.className = 'reference';
      section.append(original);
    }
    const list = node('ul');
    for (const entry of passages) {
      const li = node('li');
      const label = node('label');
      const box = node('input');
      box.type = 'checkbox';
      box.dataset.key = entry.key;
      box.setAttribute('aria-label', 'Complete ' + entry.label);
      box.disabled = !signedIn;
      box.onchange = () => mark(box, current);
      label.append(box);
      const links = node('div');
      for (const link of entry.links) {
        const a = node('a', link.label);
        a.href = link.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.title = 'Open ' + link.label + ' in YouVersion (NASB1995)';
        links.append(a);
      }
      li.append(label, links);
      list.append(li);
    }
    section.append(list);
    el('main-reading').append(section);
  }

  function renderDay(number) {
    current = number;
    picker.value = dateFor(start, current);
    month = monthStart(picker.value);
    const day = plan[number - 1];
    el('day-title').textContent = 'Day ' + current;
    el('day-date').textContent = format(picker.value, {dateStyle:'full'});
    el('prev-day').disabled = number === 1;
    el('next-day').disabled = number === DAYS;
    el('main-reading').replaceChildren();
    readings('Main Reading', day.main_reading, day.main);
    readings('Supplemental Reading', day.supplemental_reading, day.supplemental);
    el('reflection').textContent = day.reflection;
    el('thankful').textContent = day.thankful_prompt;
    const url = day.video_url?.trim();
    el('video').hidden = !(/^https?:\/\//i.test(url) && day.video_title?.trim());
    el('video-link').textContent = day.video_title;
    if (el('video').hidden) el('video-link').removeAttribute('href');
    else el('video-link').href = url;
    updateProgress();
  }

  function navigate(n, fromCalendar = false) {
    if (!validDay(n)) {
      picker.value = dateFor(start, current);
      return;
    }
    renderDay(n);
    if (fromCalendar && matchMedia('(max-width:820px)').matches) el('day-navigation').scrollIntoView();
    if (!signedIn) return;
    // Serialize navigation so slower writes cannot replace a more recent selection.
    lastVisit = lastVisit.then(() => store.visit(n)).catch(() => {
      if (current === n) notice('Couldn’t save your place. Select this day again to retry.');
    });
  }
  el('prev-day').onclick = () => navigate(current - 1);
  el('next-day').onclick = () => navigate(current + 1);
  el('today').onclick = () => navigate(dayFor(start, today()), true);
  picker.onchange = () => navigate(dayFor(start, picker.value), true);

  function moveMonth(offset) {
    const date = new Date(month);
    date.setUTCMonth(date.getUTCMonth() + offset);
    month = date.toISOString().slice(0,10);
    calendar();
  }
  el('back-month').onclick = () => moveMonth(-1);
  el('next-month').onclick = () => moveMonth(1);

  function calendar() {
    visibleDate = today();
    const now = dayFor(start, visibleDate);
    el('today').hidden = !validDay(now);
    el('month').textContent = format(month, {month:'long',year:'numeric'});
    el('back-month').disabled = month === monthStart(start);
    el('next-month').disabled = month === monthStart(picker.max);
    const dates = el('dates');
    const focusDay = dates.contains(document.activeElement) && document.activeElement.dataset.day;
    dates.replaceChildren();
    for (let i = 1; i <= 31; i++) {
      const date = dateFor(month, i);
      if (monthStart(date) !== month) break;
      const n = dayFor(start, date);
      if (!validDay(n)) continue;
      const btn = node('button', String(i));
      const state = dayStatus(n, now, complete);
      const marker = season(plan[n - 1], start);
      btn.dataset.day = n;
      if (!dates.childElementCount) btn.style.gridColumnStart = new Date(date).getUTCDay() + 1;
      btn.classList.add(state);
      if (marker) btn.classList.add(marker.toLowerCase());
      if (now === n) btn.setAttribute('aria-current', 'date');
      btn.setAttribute('aria-pressed', String(n === current));
      const status = {catchup:'Catch up',complete:'Completed',today:'Today',upcoming:'Upcoming'}[state];
      btn.title = [format(date), 'Day ' + n, status, marker && marker + ' reading'].filter(Boolean).join(' · ');
      btn.setAttribute('aria-label', btn.title);
      btn.onclick = () => navigate(n, true);
      dates.append(btn);
      if (String(n) === focusDay) btn.focus({preventScroll:true});
    }
  }

  async function image() {
    if (!signedIn || !complete) return;
    if (!el('reward').open) {
      await drawProgress(el('pieces'), 0);
      return;
    }
    const count = complete.size;
    el('enlarge').hidden = !count;
    el('pieces').setAttribute('aria-label', 'Completion image, ' + count + ' of 365 pieces revealed');
    try {
      await drawProgress(el('pieces'), count);
      el('image-status').textContent = '';
    } catch { el('image-status').textContent = 'Couldn’t load the image. Close and reopen to retry.'; }
  }
  el('reward').ontoggle = image;

  // Move the same masked canvas into the dialog, never a second image.
  const dialog = el('large-view');
  el('enlarge').onclick = () => {
    dialog.prepend(el('pieces'));
    dialog.showModal();
  };
  dialog.onclose = () => el('enlarge').before(el('pieces'));

  function updateProgress() {
    for (const box of el('main-reading').querySelectorAll('input')) {
      box.disabled = !signedIn || pending.has(current + '/' + box.dataset.key);
      if (!box.disabled || !signedIn) box.checked = !!saved.get(current)?.has(box.dataset.key);
    }
    complete = completedDays(plan, saved);
    el('progress-bar').value = complete.size;
    el('percent').textContent = percentage(complete.size) + '%';
    el('progress-text').textContent = complete.size + ' of ' + DAYS + ' days completed';
    calendar();
    image();
  }

  async function mark(box, n) {
    const checked = box.checked;
    const key = box.dataset.key;
    box.disabled = true;
    version++;
    pending.add(n + '/' + key);
    el('saved').textContent = 'Saving…';
    notice('');
    try {
      await store.mark(n, key, checked);
      if (!saved.has(n)) saved.set(n, new Set());
      if (checked) saved.get(n).add(key);
      else saved.get(n).delete(key);
    } catch {
      notice('Couldn’t save your reading. Check your connection and try again.');
      el('status').scrollIntoView({block:'nearest'});
    } finally {
      pending.delete(n + '/' + key);
      box.disabled = false;
      el('saved').textContent = pending.size ? 'Saving…' : '';
      updateProgress();
    }
  }

  // Refresh on return and while active. Never apply a stale response over a newer local save.
  async function sync() {
    if (!plan || el('reader').hidden || document.hidden) return;
    if (visibleDate !== today()) calendar();
    if (!signedIn || refreshing || pending.size) return;
    const snapshot = version;
    refreshing = true;
    try {
      const rows = await store.progress();
      if (snapshot === version) {
        saved = progressByDay(rows);
        updateProgress();
        el('saved').textContent = '';
      }
    } catch {
      if (!pending.size) el('saved').textContent = 'Couldn’t sync. Your saved progress will refresh when you reconnect.';
    } finally { refreshing = false; }
  }
  window.addEventListener('focus', sync);
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', sync);
  setInterval(sync, 60000);

  el('guest').onclick = () => openPlan({start_date:START,last_viewed_day:1})
    .catch(() => notice('Couldn’t load readings. Please try again.'));
  el('return-login').onclick = () => screen('login');
  async function initialize() {
    if (!signedIn) {
      screen('login');
      if (loginError) notice('Your link didn’t work. Request a new link and open it in this browser.');
      return;
    }
    try {
      const settings = await store.settings();
      if (!settings) showWelcome();
      else await openPlan(settings);
    } catch { notice('We couldn’t load your saved plan. Check your connection and refresh the page.'); }
  }
  initialize();
}
