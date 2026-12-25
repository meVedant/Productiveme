(function () {
'use strict';
const N = window.Native || null;            // Android side. Missing in a normal browser.
const KEY = 'dailygrid';
const DEMO = !!window.DG_DEMO;                  // Try-out copy: keeps everything in memory only.
const mem = {}, demoLS = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const LS = () => (DEMO ? demoLS : window.localStorage);
const hostTheme = DEMO ? document.documentElement.dataset.theme : '';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = L.WD, D3 = DAYS.map(d => d.slice(0, 3));
const dd = d => +d.slice(8), mm = d => +d.slice(5, 7) - 1, yy = d => +d.slice(0, 4);
const short = d => dd(d) + ' ' + MON[mm(d)];
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const pc = L.pc;
const P = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
  up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', rest: '<path d="M9 7v10M15 7v10"/>', play: '<path d="M8 5.5l10 6.5-10 6.5z"/>',
  today: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.2l2.6 2.6 4.8-5"/>', grid: '<path d="M4 6h4M12 6h.01M16 6h4M4 12h8M16 12h4M4 18h.01M8 18h12"/>', stats: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  bin: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5"/>', grow: '<path d="M4 17l5.5-6 4 4L20 7M15 7h5v5"/>', more: '<path d="M4 7h16M4 12h16M4 17h16"/>', edit: '<path d="M5 19h3.5L19 8.5 15.5 5 5 15.5z"/>', half: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/>', note: '<path d="M6 4h12v16H6zM9 9h6M9 13h6"/>', open: '<path d="M5 12h14M13 6l6 6-6 6"/>', num: '<path d="M9 4L7 20M17 4l-2 16M4 9h16M4 15h16"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

// ---------- data ----------
let st, memo = {}, undoJson = null, afterJson = null, undoArm = false;
let lost = false;
function readRaw() { try { return N ? (N.load() || null) : LS().getItem(KEY); } catch (e) { return null; } }
function load() {
  const raw = readRaw(); lost = !raw;
  if (raw) { try { st = L.clean(JSON.parse(raw)); memo = {}; return; } catch (e) { if (N) N.keepBroken(); else try { LS().setItem(KEY + '-broken', raw); } catch (_) {} lost = true; setTimeout(() => { if (L.isBlank(st)) toast('Your data could not be read. Restore a backup from More.'); }, 1200); } }
  st = L.seed ? L.seed() : L.blank(); memo = {}; save();
}
function save() {
  st.rev++; st.updated = Date.now(); memo = {};
  const s = JSON.stringify(st);
  if (undoArm) { afterJson = s; undoArm = false; }
  try { if (N) { if (!N.save(s, String(st.rev))) throw 0; } else LS().setItem(KEY, s); }
  catch (e) { toast('Could not save. Check free space on this device.'); }
  if (!N) Safe.keep(s);
  if (S.cfg) S.soon();
}
// A widget or a reminder may have changed the file since this page read it. Take that first.
function sync() { if (!N || +N.rev() === st.rev) return; try { st = L.clean(JSON.parse(readRaw())); memo = {}; } catch (e) {} }
const commit = () => { save(); render(); };
const keepUndo = () => { undoJson = JSON.stringify(st); afterJson = null; undoArm = true; };
const T = () => L.todayStr(st);
const H = id => st.habits.find(h => h.id === id);
const active = () => st.habits.filter(h => !h.archived);
const m1 = (k, f) => (k in memo ? memo[k] : (memo[k] = f()));
const streak = h => m1('s' + h.id, () => L.streak(st, h, T()));
const strength = h => m1('g' + h.id, () => L.strength(st, h, T()));
const coach = () => m1('coach', () => { const t = T(), sn = st.settings.snooze, seen = new Set(); return L.insights(st, t).filter(i => { if (sn[i.key] && sn[i.key] > t || i.h && sn['h:' + i.h] > t) return false; if (i.h) { if (seen.has(i.h)) return false; seen.add(i.h); } return true; }); });
const points = () => m1('pts', () => L.points(st, T()));
const nowMin = d => { if (d !== T()) return undefined; const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
let info = { native: false };
const readInfo = () => { info = { native: false }; if (N) try { info = Object.assign({ native: true }, JSON.parse(N.info())); } catch (e) {} };

// ---------- view state ----------
const V = { tab: 'today', stack: [], day: null, gridMode: 'week', gridAt: null, range: 30, cal: null, draft: null };
const top = () => V.stack[V.stack.length - 1];
let lastView = '';

function theme() {
  const t = st.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && (info.native ? info.night : hostTheme ? hostTheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (N) N.theme(dark); else document.querySelector('meta[name=theme-color]').content = dark ? '#10171e' : '#edf1f5';
}
function render() {
  const t = top(), v = $('#view'), key = t ? t.p + (t.id || '') : V.tab;
  const y = key === lastView ? v.scrollTop : 0, gx = $('.gridwrap') && key === lastView ? $('.gridwrap').scrollLeft : null;
  const ae = document.activeElement, fid = ae && ae.id, fsel = !fid && ae && ae !== document.body ? focusSel(ae) : '';
  v.innerHTML = '<div class="wrap">' + (t ? PAGES[t.p](t) : TABS[V.tab]()) + '</div>';
  lastView = key; v.scrollTop = y;
  const gw = $('.gridwrap'); if (gw) { if (gx !== null) gw.scrollLeft = gx; else if (V.gridMode === 'month') { const n = $('.gh.now'); if (n) gw.scrollLeft = n.offsetLeft + n.offsetWidth - gw.clientWidth + 8; } }
  document.querySelectorAll('.heat').forEach(e => { e.scrollLeft = e.scrollWidth; });
  if (fid && $('#' + fid)) $('#' + fid).focus({ preventScroll: true });
  else if (fsel && !sheetOpen) { const f = document.querySelector(fsel); if (f) f.focus({ preventScroll: true }); }
  $('#nav').innerHTML = '<div class="in">' + [['today', 'Today'], ['grid', 'Grid'], ['stats', 'Stats'], ['grow', 'Improve'], ['more', 'More']].map(([k, n]) => `<button data-a="tab" data-v="${k}" ${V.tab === k && !t ? 'aria-current="page"' : ''}>${ic(k)}${n}</button>`).join('') + '</div>';
  timerBar(); guard();
}
// A selector that finds the same button again after the screen is redrawn.
function focusSel(e) { if (!e.dataset || !e.dataset.a) return ''; return ['a', 'h', 'd', 'v', 'k', 'x'].filter(k => e.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(e.dataset[k])}"]`).join('') + (e.closest('#nav') ? '' : ':not(#nav *)'); }
let guarded = false;
function guard() { if (N || DEMO || guarded || !(sheetOpen || V.stack.length || V.tab !== 'today')) return; try { history.pushState({ g: 1 }, ''); guarded = true; } catch (e) {} }
const go = (p, id, x) => { const ae = document.activeElement; V.stack.push(Object.assign({ p, id, from: ae && ae !== document.body ? focusSel(ae) : '' }, x)); render(); };
const back = () => { const f = V.stack.pop(); render(); const e = f && f.from && document.querySelector(f.from); if (e) e.focus({ preventScroll: true }); };
const topbar = (title, right, isBack) => `<header class="top">${isBack ? `<button class="ib back" data-a="back" aria-label="Back">${ic('left')}</button>` : ''}<h1>${title}</h1>${right || ''}</header>`;

// ---------- shared pieces ----------
function dot(h, d, c, calNum) {
  let inner = '', s = '';
  const v = L.value(st, h, d);
  if (calNum) inner = dd(d);
  else if (c === 'done') inner = ic('check');
  else if (c === 'rest') inner = ic('rest');
  else if (c === 'part') inner = v;
  if (c === 'part') s = ` style="--p:${Math.round(L.frac(st, h, d) * 100)}%"`;
  return `<span class="dot"${s}>${inner}</span>`;
}
const SAY = { done: 'done', tiny: 'small version done', rest: 'rest day', part: 'started', open: 'not done yet', miss: 'missed', off: 'not planned', future: 'later' };
// Which cells join up. Neighbours done = solid band. Kept alive by rest, small or unplanned days = thin line.
function links(h, days, states) {
  const good = c => c === 'done' || c === 'tiny', soft = c => c === 'rest' || c === 'off';
  const l = days.map(() => ['', '']);
  let prev = -1;
  states.forEach((c, i) => {
    if (good(c)) {
      if (prev >= 0) {
        const thick = prev === i - 1 && c === 'done' && states[prev] === 'done';
        for (let j = prev; j < i; j++) { l[j][1] = thick ? 'thick' : 'thin'; l[j + 1][0] = thick ? 'thick' : 'thin'; }
      }
      prev = i;
    } else if (!soft(c)) prev = -1;
  });
  return l;
}
function cells(h, days, o) {
  const t = T(), pad = 8, ext = [];
  for (let i = -pad; i < days.length + pad; i++) ext.push(L.add(days[0], i));
  const stt = ext.map(d => L.cell(st, h, d, t)), lk = links(h, ext, stt);
  return days.map((d, i) => {
    const c = stt[i + pad], [a, b] = lk[i + pad], fut = d > t;
    const first = o.wrap && i % 7 === 0, last = o.wrap && i % 7 === 6;
    return `<button class="cell s-${c} c${h.color}${d === t ? (o.wrap ? ' istoday' : ' now') : ''}" ${fut ? 'disabled' : `data-a="gridtap" data-long="menu" data-h="${h.id}" data-d="${d}"`} aria-label="${esc(h.name)}, ${short(d)}, ${SAY[c]}"${o.hide && o.hide(d) ? ' style="visibility:hidden"' : ''}>${a && !(first && i) ? `<i class="lk l ${a}"></i>` : ''}${b && !last ? `<i class="lk r ${b}"></i>` : ''}${dot(h, d, c, o.nums)}</button>`;
  }).join('');
}
const swt = (a, on, label, x) => `<button class="sw" role="switch" aria-checked="${!!on}" aria-label="${label}" data-a="${a}" ${x || ''}></button>`;
const segm = (a, opts, cur) => `<div class="seg">${opts.map(([v, n]) => `<button data-a="${a}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${n}</button>`).join('')}</div>`;

// ---------- Today ----------
const PARTS = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['any', 'Any time']];
const TABS = {}, PAGES = {};
function hrow(h, d) {
  const c = L.cell(st, h, d, T()), v = L.value(st, h, d), s = streak(h);
  let sub = '';
  if (L.isWeekly(h)) { const n = L.weekCount(st, h, d); sub = `${n} of ${h.sched.times} this week`; }
  else if (c === 'rest') sub = 'Rest day'; else if (c === 'tiny') sub = 'Small version done';
  else if (L.isUnit(h)) sub = `${Math.max(0, v)} of ${L.target(h, d)} ${esc(h.unit)}`;
  else if (h.cue) sub = esc(h.cue);
  if (L.isUnit(h) && h.cue && c !== 'rest') sub += '. ' + esc(h.cue);
  return `<div class="row c${h.color}"><button class="tick s-${c === 'miss' || c === 'off' ? 'open' : c}" data-a="tap" data-long="menu" data-h="${h.id}" data-d="${d}" aria-label="${esc(h.name)}, ${SAY[c]}">${dot(h, d, c)}</button>
  <button class="main" data-a="menu" data-long="menu" data-h="${h.id}" data-d="${d}"><b>${esc(h.name)}</b>${sub ? `<span>${sub}</span>` : ''}</button>
  ${h.type === 'time' && c !== 'done' && d === T() ? `<button class="ib" data-a="startTimer" data-h="${h.id}" aria-label="Start timer for ${esc(h.name)}">${ic('play')}</button>` : s.cur > 1 ? `<span class="run">${plural(s.cur, s.unit)}</span>` : ''}</div>`;
}
const MOOD = ['Bad', 'Low', 'Okay', 'Good', 'Great'], ENERGY = ['Drained', 'Low', 'Okay', 'Good', 'High'];
function coachCard(i) { return `<div class="coach"><b>${esc(i.text)}</b><p>${esc(i.why)}</p><div class="btns" style="margin-top:10px">${i.action ? `<button class="btn alt" data-a="coach" data-x="${esc(i.action.a)}" data-h="${i.action.h || ''}" data-v="${esc(i.action.v || '')}">${esc(i.action.label)}</button>` : ''}<button class="link" data-a="snooze" data-v="${esc(i.key)}" data-h="${i.h}">Not now</button></div></div>`; }

TABS.today = () => {
  const t = T(), d = V.day && V.day < t ? V.day : t; if (d === t) V.day = null;
  const w0 = L.weekStart(st, d), wk = [0, 1, 2, 3, 4, 5, 6].map(i => L.add(w0, i)), inf = L.dayInfo(st, d);
  const due = active().filter(h => !L.isWeekly(h) && (L.isDue(h, d) || L.value(st, h, d)));
  const flex = active().filter(h => L.isWeekly(h) && L.isDue(h, d));
  const groups = PARTS.map(([k, n]) => [n, due.filter(h => h.part === k)]).filter(g => g[1].length);
  let o = topbar(`${DAYS[L.dow(d)]}, ${dd(d)} ${MONTH[mm(d)]}`, `<button class="ib" data-a="new" aria-label="Add a habit">${ic('plus')}</button>`);
  o += `<div class="strip">${wk.map(x => { const i = L.dayInfo(st, x); return `<button data-a="day" data-v="${x}" ${x > t ? 'disabled' : ''} aria-pressed="${x === d}" aria-label="${DAYS[L.dow(x)]} ${short(x)}, ${i.done} of ${i.total} done">${D3[L.dow(x)]}<b>${dd(x)}</b><i style="--w:${Math.round(i.frac * 100)}%"></i></button>`; }).join('')}</div>`;
  if (inf.total) {
    o += `<div class="daybar" aria-hidden="true">${inf.list.map(h => `<i class="c${h.color}" style="--w:${Math.round(L.frac(st, h, d) * 100)}%"></i>`).join('')}</div>`;
    o += `<div class="count"><b class="num">${inf.done === inf.total ? 'All ' + inf.total + ' done' : inf.done + ' of ' + inf.total + ' done'}</b>${d !== t ? `<button class="link" data-a="day" data-v="${t}">Back to today</button>` : st.settings.game ? `<span class="mute small num">Level ${points().level}</span>` : ''}</div>`;
  }
  if (d === t && !info.native && WEB && active().length && !st.settings.setupHidden) {
    const steps = [];
    if (!standalone()) steps.push(['install', 'Put it on your home screen']);
    if (!S.cfg) steps.push(['syncSheet', 'Turn on sync, so a new phone gets everything']);
    if (steps.length) o += `<div class="setup"><button class="main" data-a="${steps[0][0]}">${steps[0][1]}<small>${steps.length > 1 ? steps.length + ' setup steps left' : 'Last setup step'}</small></button><button class="ib" data-a="hideSetup" aria-label="Hide setup steps">${ic('x')}</button></div>`;
  }
  if (S.cfg && S.err) o += `<div class="setup"><button class="main" data-a="syncSheet">Sync has stopped<small>${esc(S.err)}</small></button></div>`;
  if (d === t && info.native && !st.settings.setupHidden) {
    const steps = [];
    if (!info.notif) steps.push(['askNotif', 'Turn on reminders']);
    if (info.canPin && !info.widgets) steps.push(['widgets', 'Put the widget on your home screen']);
    if (!info.linked) steps.push(['linkBackup', 'Pick a place for automatic backups']);
    if (steps.length) o += `<div class="setup"><button class="main" data-a="${steps[0][0]}">${steps[0][1]}<small>${steps.length > 1 ? steps.length + ' setup steps left' : 'Last setup step'}</small></button><button class="ib" data-a="hideSetup" aria-label="Hide setup steps">${ic('x')}</button></div>`;
  }
  const away = d === t ? L.emptyRun(st, t) : 0, ydone = st.settings.ydayHidden === t;
  if (away >= 3 && !ydone) o += `<section class="list"><div class="coach"><b>Welcome back.</b><p>${away} days with nothing ticked. That happens. Pick up from today, or mark those days as time off so they do not count.</p><div class="btns" style="margin-top:10px"><button class="btn" data-a="restart">Start again today</button><button class="btn alt" data-a="away" data-v="${away}">I was away</button></div></div></section>`;
  if (d === t && st.settings.change && st.settings.changeWeek >= L.add(L.weekStart(st, t), -7)) o += `<p class="change"><b>This week's change:</b> ${esc(st.settings.change)}</p>`;
  if (!active().length) o += `<section class="pad"><h2>No habits yet</h2><p class="mute">Start with one or two. Small ones stick best.</p><div class="btns"><button class="btn" data-a="new">Add a habit</button><button class="btn alt" data-a="import">Restore a backup file</button>${WEB ? '<button class="btn alt" data-a="syncSheet">Connect sync</button>' : ''}</div></section>`;
  const oo = st.settings.openOnly && d === t, shut = h => { const c = L.cell(st, h, d, t); return c === 'done' || c === 'rest' || c === 'tiny' || (L.isWeekly(h) && L.weekCount(st, h, d) >= h.sched.times); };
  const vis = hs => oo ? hs.filter(h => !shut(h)) : hs; let hidden = 0;
  for (const [n, hs] of groups) { const v = vis(hs); hidden += hs.length - v.length; if (v.length) o += `<section>${groups.length > 1 ? `<h2>${n}</h2>` : ''}<div class="list">${v.map(h => hrow(h, d)).join('')}</div></section>`; }
  if (flex.length) { const v = vis(flex); hidden += flex.length - v.length; if (v.length) o += `<section><h2>Any day this week</h2><div class="list">${v.map(h => hrow(h, d)).join('')}</div></section>`; }
  if (d === t && (oo || [...due, ...flex].some(shut))) o += `<p class="mute small" style="margin-top:10px">${oo && hidden ? plural(hidden, 'finished habit') + ' hidden. ' : ''}<button class="link" data-a="openOnly">${oo ? 'Show all' : 'Hide finished'}</button></p>`;
  if (d < t && active().length && !due.length && !flex.length) { const f = active().reduce((m, h) => h.created < m ? h.created : m, t); if (f > d) o += `<p class="mute" style="margin-top:12px">Your habits start on ${DAYS[L.dow(f)]}, ${short(f)}. To tick an earlier day, open a habit from the Grid and hold a day.</p>`; }
  if (false) {}
  else if (d === t && !ydone) {
    const y = L.add(t, -1), left = h => st.settings.rests - L.restsUsed(st, h, y);
    const blank = active().filter(h => !L.isWeekly(h) && L.cell(st, h, y, t) === 'miss');
    if (blank.length) o += `<section><h2>Yesterday</h2><p class="sub">Did any of these happen? Fill them in now.</p><div class="list">${blank.map(h => `<div class="row c${h.color}" style="flex-wrap:wrap"><button class="main" data-a="habit" data-h="${h.id}"><b>${esc(h.name)}</b></button><div class="yd"><button class="chip" data-a="mDone" data-h="${h.id}" data-d="${y}">Done</button>${L.isUnit(h) ? '' : `<button class="chip" data-a="mTiny" data-h="${h.id}" data-d="${y}">Small</button>`}${left(h) > 0 ? `<button class="chip" data-a="mRest" data-h="${h.id}" data-d="${y}">Rest</button>` : ''}</div></div>`).join('')}</div><button class="link" data-a="hideYday">Leave them as missed</button></section>`;
    const urgent = coach().find(i => i.p >= 75);
    if (urgent && !blank.length) o += `<section class="list">${coachCard(urgent)}</section>`;
  }
  // to-dos
  const td = st.todos.filter(x => d === t ? (!x.done && (!x.due || x.due <= t)) || x.done === t : x.done === d);
  const later = d === t ? st.todos.filter(x => !x.done && x.due > t).sort((a, b) => a.due < b.due ? -1 : 1) : [];
  const trow = x => `<div class="row"><button class="tick ${x.done ? 's-done' : ''}" style="--c:var(--ink);--m:var(--on-ink)" data-a="todo" data-v="${x.id}" aria-label="${x.done ? 'Mark as not done' : 'Mark as done'}: ${esc(x.text)}"><span class="dot">${x.done ? ic('check') : ''}</span></button><button class="main" data-a="todoEdit" data-v="${x.id}"><b style="font-weight:500${x.done ? ';text-decoration:line-through;opacity:.6' : ''}">${esc(x.text)}</b>${x.due && !x.done ? `<span>${x.due < t ? 'Late, was due ' : 'Due '}${x.due === t ? 'today' : short(x.due)}</span>` : ''}</button></div>`;
  o += `<section><h2>To-do</h2>${td.length || later.length ? `<div class="list">${td.map(trow).join('')}${later.map(trow).join('')}</div>` : ''}${d === t ? `<form data-f="addTodo" style="display:flex;gap:8px;margin-top:8px"><input type="text" id="todoIn" maxlength="300" placeholder="Add a task" aria-label="New task" enterkeyhint="done"><button class="btn" aria-label="Add task for today">Today</button><button type="button" class="btn alt" data-a="addTodoTom">Tomorrow</button></form>` : td.length ? '' : '<p class="mute small">Nothing finished on this day.</p>'}</section>`;
  // check-in
  const y = st.days[d] || {};
  o += `<section><h2>How was ${d === t ? 'today' : 'this day'}?</h2><div class="pad"><span class="lab">Mood</span><div class="scale">${MOOD.map((n, i) => `<button data-a="feel" data-k="mood" data-v="${i + 1}" data-d="${d}" aria-pressed="${y.mood === i + 1}">${n}</button>`).join('')}</div>
  <span class="lab" style="margin-top:16px">Energy</span><div class="scale">${ENERGY.map((n, i) => `<button data-a="feel" data-k="energy" data-v="${i + 1}" data-d="${d}" aria-pressed="${y.energy === i + 1}">${n}</button>`).join('')}</div>
  <label class="f"><span>Hours slept</span><input type="number" inputmode="decimal" min="0" max="24" step="0.25" value="${y.sleep || ''}" data-c="sleep" data-d="${d}"></label>
  <label class="f"><span>Note</span><textarea data-c="note" data-d="${d}" maxlength="5000" placeholder="What helped? What got in the way?">${esc(y.note)}</textarea></label></div></section>`;
  return o;
};

// ---------- Grid ----------
TABS.grid = () => {
  const t = T(), hs = active(), week = V.gridMode === 'week';
  const at = V.gridAt || t; let days, title;
  if (week) { const a = L.weekStart(st, at); days = [0, 1, 2, 3, 4, 5, 6].map(i => L.add(a, i)); title = mm(a) === mm(days[6]) ? `${dd(a)} to ${short(days[6])}` : `${short(a)} to ${short(days[6])}`; }
  else { const a = at.slice(0, 8) + '01'; days = []; for (let d = a; mm(d) === mm(a); d = L.add(d, 1)) days.push(d); title = MONTH[mm(a)] + ' ' + yy(a); }
  const isNow = days.includes(t), last = days[days.length - 1];
  let o = topbar(title, `<button class="ib" data-a="gridMove" data-v="-1" aria-label="Earlier">${ic('left')}</button><button class="ib" data-a="gridMove" data-v="1" aria-label="Later" ${last >= t ? 'disabled style="opacity:.3"' : ''}>${ic('right')}</button>`);
  o += `<div style="display:flex;gap:10px;align-items:center;margin-bottom:14px"><div style="flex:1;max-width:240px">${segm('gridMode', [['week', 'Week'], ['month', 'Month']], V.gridMode)}</div>${isNow ? '' : `<button class="link" data-a="gridNow">Go to today</button>`}</div>`;
  if (!hs.length) return o + '<p class="mute">Add a habit on the Today tab and it shows up here.</p>';
  o += `<div class="gridwrap"><div class="gt ${week ? '' : 'month'}" style="grid-template-columns:${week ? 'minmax(112px,31%) repeat(7,1fr)' : `116px repeat(${days.length},40px)`}">`;
  o += `<div class="gn"></div>` + days.map(d => `<div class="gh${d === t ? ' now' : ''}"><b>${dd(d)}</b>${week ? D3[L.dow(d)] : D3[L.dow(d)].slice(0, 2)}</div>`).join('');
  for (const h of hs) o += `<button class="gn c${h.color}" data-a="habit" data-h="${h.id}"><i></i><span>${esc(h.name)}${L.isPaused(h, t) ? '<small>Paused</small>' : ''}</span></button>` + cells(h, days, {});
  o += `<div class="gn gf">Day total</div>` + days.map(d => { const i = L.dayInfo(st, d); return `<div class="gf${d === t ? ' now' : ''}">${d > t || !i.total ? '' : week ? i.done + '/' + i.total : Math.round(i.frac * 100)}</div>`; }).join('') + '</div></div>';
  o += `<p class="mute small" style="margin-top:12px">Tap to tick. Hold for rest day, small version, a number or a note.</p><div class="btns"><button class="btn" data-a="new">Add habit</button><button class="btn alt" data-a="arrange">Edit or delete habits</button></div>`;
  return o;
};

// ---------- charts ----------
const CW = () => Math.min(680, document.documentElement.clientWidth) - 64;
const bar = (label, val, w, tip, cls, a) => `<${a ? 'button' : 'div'} class="bar ${cls || ''}" ${a || ''} data-tip="${esc(tip || '')}"><span>${label}</span><em>${val}</em><i style="--w:${Math.max(0, Math.min(100, w))}%"></i></${a ? 'button' : 'div'}>`;
function columns(items, o) { // items: {v 0..1|null, tip, lab}
  const w = CW(), R = 42, h = o.h || 130, n = items.length, base = h - 20, gap = n > 60 ? 1 : 2, bw = Math.min(24, (w - R) / n - gap), step = (w - R) / n;
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.label)}">`;
  for (const g of [0, .5, 1]) { const y = base - g * (base - 8); s += `<line class="grid" x1="0" x2="${w - R}" y1="${y}" y2="${y}"/><text x="${w}" y="${y + 4}" text-anchor="end">${g * 100}%</text>`; }
  items.forEach((it, i) => {
    const x = i * step + (step - bw) / 2;
    if (it.v !== null) { const bh = Math.max(2, it.v * (base - 8)), r = Math.min(4, bw / 2, bh); s += `<path fill="var(--ink)" d="M${x} ${base}v${-(bh - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${bh - r}z"/>`; }
    s += `<rect x="${i * step}" y="0" width="${step}" height="${base}" fill="transparent" data-tip="${esc(it.tip)}"/>`;
    if (it.lab) s += `<text x="${Math.min(w - R - 12, Math.max(18, x + bw / 2))}" y="${h - 3}" text-anchor="middle">${it.lab}</text>`;
  });
  return s + '</svg>';
}
function line(pts, o) { // pts: {x,y,tip}
  const w = CW(), h = o.h || 150, xs = pts.map(p => p.x), ys = pts.map(p => p.y).concat(o.goal != null ? [o.goal] : []);
  let lo = o.min != null ? o.min : Math.min(...ys), hi = o.max != null ? o.max : Math.max(...ys); if (lo === hi) { lo -= 1; hi += 1; }
  const pad = o.min != null ? 0 : (hi - lo) * .12; lo -= pad; hi += pad;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), R = 56, X = x => x1 === x0 ? (w - R) / 2 : 6 + (x - x0) / (x1 - x0) * (w - R - 12), Y = y => h - 22 - (y - lo) / (hi - lo) * (h - 34);
  const f = o.fmt || (v => Math.round(v * 10) / 10);
  let s = `<svg class="chart ${o.cls || ''}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.label)}">`;
  for (const g of o.ticks || [Math.min(...ys), Math.max(...ys)]) s += `<line class="grid" x1="0" x2="${w - R}" y1="${Y(g)}" y2="${Y(g)}"/><text x="${w}" y="${Y(g) + 4}" text-anchor="end">${f(g)}</text>`;
  if (o.goal != null) s += `<line x1="0" x2="${w - R}" y1="${Y(o.goal)}" y2="${Y(o.goal)}" stroke="var(--mute)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="2" y="${Y(o.goal) - 5}">${esc(o.goalText || 'Target')}</text>`;
  s += `<polyline fill="none" stroke="${o.color || 'var(--ink)'}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(p => X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>`;
  if (o.dots) pts.forEach(p => { s += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="4" fill="${o.color || 'var(--ink)'}" stroke="var(--panel)" stroke-width="2"/>`; });
  const e = pts[pts.length - 1]; s += `<circle cx="${X(e.x)}" cy="${Y(e.y)}" r="5" fill="${o.color || 'var(--ink)'}" stroke="var(--panel)" stroke-width="2"/>`;
  const st2 = (w - R) / pts.length; pts.forEach(p => { s += `<rect x="${X(p.x) - Math.max(6, st2 / 2)}" y="0" width="${Math.max(12, st2)}" height="${h - 20}" fill="transparent" data-tip="${esc(p.tip)}"/>`; });
  s += `<text x="0" y="${h - 3}">${o.from}</text><text x="${w - R}" y="${h - 3}" text-anchor="end">${o.to}</text>`;
  return s + '</svg>';
}
function heat(t) {
  const c = 13, g = 3, end = L.weekStart(st, t), W = 53, a = L.add(end, -7 * (W - 1)); let s = '', lastM = -1;
  for (let w = 0; w < W; w++) for (let r = 0; r < 7; r++) {
    const d = L.add(a, w * 7 + r); if (d > t) continue; const i = L.dayInfo(st, d), q = !i.total || !i.frac ? 0 : i.frac < .34 ? 1 : i.frac < .67 ? 2 : i.frac < 1 ? 3 : 4;
    if (r === 0 && mm(d) !== lastM) { if (dd(d) <= 7) s += `<text x="${w * (c + g)}" y="10">${MON[mm(d)]}</text>`; lastM = mm(d); }
    s += `<rect x="${w * (c + g)}" y="${16 + r * (c + g)}" width="${c}" height="${c}" rx="3" fill="var(--q${q})" data-tip="${short(d)}: ${i.done} of ${i.total} done"/>`;
  }
  const w = W * (c + g);
  return `<div class="heat"><svg class="chart" style="width:${w}px;height:${16 + 7 * (c + g)}px" viewBox="0 0 ${w} ${16 + 7 * (c + g)}" role="img" aria-label="Share of habits done each day for one year">${s}</svg></div><div class="key">None ${[0, 1, 2, 3, 4].map(q => `<i style="background:var(--q${q})"></i>`).join('')} All</div>`;
}

// ---------- Stats ----------
TABS.stats = () => {
  const t = T(), n = V.range, from = L.add(t, 1 - n), a = L.overall(st, from, t, t), b = L.overall(st, L.add(from, -n), L.add(from, -1), t);
  let o = topbar('Stats') + segm('range', [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, 'Year']], n);
  if (a.pct === null) return o + '<section><p class="mute">Tick a habit and your charts show up here.</p></section>' + numbers(from, n);
  const g = b.pct !== null && b.due >= 3 ? Math.round((a.pct - b.pct) * 100) : null;
  o += `<section class="pad"><div style="display:flex;align-items:flex-end;gap:14px;flex-wrap:wrap"><span class="big">${pc(a.pct)}</span><span style="flex:1;min-width:150px">of planned habits done${g === null ? '' : `<br><span class="mute small">${g === 0 ? 'Same as' : g > 0 ? 'Up ' + g + ' points from' : 'Down ' + -g + ' points from'} the ${n} days before</span>`}</span></div>`;
  let items = [];
  const first = st.habits.reduce((m, h) => h.created < m ? h.created : m, t);
  if (n <= 90) for (let i = 0; i < n; i++) { const d = L.add(from, i), q = L.dayInfo(st, d); items.push({ v: d < first || !q.total ? null : q.frac, tip: `${short(d)}: ${q.done} of ${q.total} done`, lab: n === 7 ? D3[L.dow(d)] : (n - 1 - i) % (n === 30 ? 7 : 21) === 0 ? short(d) : '' }); }
  else for (let w = 0; w < 52; w++) { const x = L.add(t, -7 * (51 - w) - 6), y = L.add(x, 6), r = L.overall(st, x, y, t); items.push({ v: r.pct, tip: `Week to ${short(y)}: ${r.pct === null ? 'no data' : pc(r.pct)}`, lab: w % 12 === 3 ? MON[mm(y)] : '' }); }
  o += `<div style="margin-top:20px">${columns(items, { label: 'Share of habits done over time' })}</div></section>`;
  const rs = active().map(h => ({ h, r: L.rate(st, h, from, t, t) })).filter(x => x.r.pct !== null).sort((x, y) => y.r.pct - x.r.pct);
  o += `<section><h2>By habit</h2><p class="sub">Tap one for its full history.</p><div class="pad bars">${rs.map(({ h, r }) => bar(esc(h.name), pc(r.pct), r.pct * 100, '', 'c' + h.color, `data-a="habit" data-h="${h.id}"`)).join('')}</div></section>`;
  o += `<section><h2>Strength</h2><p class="sub">How automatic each habit is getting, from 0 to 100. It grows with every rep and one miss only dents it.</p><div class="pad bars">${active().map(h => ({ h, s: strength(h) })).sort((x, y) => y.s - x.s).map(({ h, s }) => bar(esc(h.name), Math.round(s * 100), s * 100, '', 'c' + h.color, `data-a="habit" data-h="${h.id}"`)).join('')}</div></section>`;
  const wd = [0, 1, 2, 3, 4, 5, 6].map(() => [0, 0]); for (let i = 0; i < n; i++) { const d = L.add(from, i), q = L.dayInfo(st, d); if (d < first || !q.total || (d === t && !q.frac)) continue; const w = L.dow(d); wd[w][0] += q.frac; wd[w][1]++; }
  o += `<section><h2>Best days of the week</h2><div class="pad">${columns([0, 1, 2, 3, 4, 5, 6].map(i => (i + st.settings.weekStart) % 7).map(i => ({ v: wd[i][1] ? wd[i][0] / wd[i][1] : null, tip: wd[i][1] ? `${DAYS[i]}: ${pc(wd[i][0] / wd[i][1])}` : `${DAYS[i]}: no data`, lab: D3[i] })), { label: 'Share done by weekday' })}</div></section>`;
  o += `<section><h2>One year</h2><div class="pad">${heat(t)}</div></section>`;
  for (const [k, title, lab] of [['mood', 'Mood', MOOD], ['energy', 'Energy', ENERGY], ['sleep', 'Hours slept', null]]) {
    const p = Object.keys(st.days).filter(d => d >= from && d <= t && st.days[d][k]).sort().map(d => ({ x: L.dn(d), y: st.days[d][k], tip: `${short(d)}: ${lab ? lab[st.days[d][k] - 1] : st.days[d][k] + ' hours'}` }));
    if (p.length >= 2) o += `<section><h2>${title}</h2><div class="pad">${line(p, { label: title + ' over time', h: 120, dots: p.length < 32, ...(lab ? { min: 1, max: 5, ticks: [1, 3, 5], fmt: v => lab[v - 1] } : {}), from: short(L.ds(p[0].x)), to: short(L.ds(p[p.length - 1].x)) })}</div></section>`;
  }
  const fm = {}; let ft = 0; for (const f of st.focus) if (f.d >= from) { fm[f.h] = (fm[f.h] || 0) + f.m; ft += f.m; }
  if (ft) { const mx = Math.max(...Object.values(fm)); o += `<section><h2>Focus time</h2><p class="sub">${dur(ft)} in total.</p><div class="pad bars">${Object.entries(fm).sort((x, y) => y[1] - x[1]).map(([id, m]) => { const h = H(id); return bar(h ? esc(h.name) : 'Other', dur(m), m / mx * 100, '', h ? 'c' + h.color : ''); }).join('')}</div></section>`; }
  return o + numbers(from, n);
};
function numbers(from, n) {
  let o = `<section><h2>Your numbers</h2><p class="sub">Track anything you can count: weight, money earned, followers, applications sent.</p>`;
  for (const m of st.metrics) {
    const ds = Object.keys(m.log).sort(), p = ds.filter(d => d >= from || n === 365).map(d => ({ x: L.dn(d), y: m.log[d], tip: `${short(d)}: ${m.log[d]} ${m.unit}` })), lastD = ds[ds.length - 1], ch = p.length > 1 ? L.round2(p[p.length - 1].y - p[0].y) : null;
    o += `<div class="pad" style="margin-bottom:10px"><div style="display:flex;align-items:center;gap:8px"><button class="main" style="flex:1;text-align:left" data-a="metricEdit" data-v="${m.id}"><b>${esc(m.name)}</b><br><span class="mute small">${lastD ? `${m.log[lastD]} ${esc(m.unit)} on ${short(lastD)}${ch === null ? '' : `, ${ch > 0 ? 'up ' + ch : ch < 0 ? 'down ' + -ch : 'no change'}`}` : 'No entries yet'}</span></button><button class="btn alt" data-a="metricLog" data-v="${m.id}">Log</button></div>${p.length > 1 ? `<div style="margin-top:14px">${line(p, { label: m.name + ' over time', dots: p.length < 40, goal: m.target, goalText: 'Target ' + m.target, from: short(L.ds(p[0].x)), to: short(L.ds(p[p.length - 1].x)) })}</div>` : ''}</div>`;
  }
  return o + `<button class="btn alt" data-a="metricEdit" data-v="">Add a number to track</button></section>`;
}
const dur = m => { m = Math.round(m); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); };

// ---------- Improve ----------
const FACTS = [
  ['Give it two months, not 21 days', 'A 2024 review of 20 studies found a middle value of 59 to 66 days, and an average of 106 to 154 days. Some habits took 4 days, some 335. Only a few of the studies measured time.', 'Singh and others, Healthcare, 2024'],
  ['One miss is fine', 'In a 12 week study of 96 people, missing a single day did not slow habit building.', 'Lally and others, 2010'],
  ['Say when and where', 'Plans like "after I make coffee, I will read" raised success across 94 studies.', 'Gollwitzer and Sheeran, 2006'],
  ['Keep spare days', 'In a 4 week walking study, a daily goal with 2 skip days a week beat both a strict daily goal and an easy goal. That is why you get a few rest days.', 'Sharif and Shu, field experiment']
];
TABS.grow = () => {
  const t = T(), c = coach(), w = L.weekStart(st, t), p = points();
  let o = topbar('Improve');
  o += `<h2>What to do next</h2><p class="sub">Worked out on this device from your own ticks.</p>`;
  o += c.length ? `<div class="list">${c.slice(0, 3).map(coachCard).join('')}</div>` : `<div class="pad mute">Nothing to fix right now. Keep ticking. Patterns by weekday, time and mood appear after two to four weeks.</div>`;
  const past = Object.keys(st.reviews).sort().reverse();
  o += `<section><h2>Weekly review</h2><p class="sub">Five minutes to look back and pick one change.</p><div class="btns" style="margin-top:0"><button class="btn" data-a="review">${reviewWeek() !== w ? 'Review last week' : st.reviews[w] ? 'Edit this week' : 'Review this week'}</button>${past.length ? `<button class="btn alt" data-a="page" data-v="journal">Past reviews and notes</button>` : Object.values(st.days).some(d => d.note) ? `<button class="btn alt" data-a="page" data-v="journal">Past notes</button>` : ''}</div></section>`;
  o += `<section><h2>Goals</h2><p class="sub">The bigger thing your habits are for.</p>`;
  if (st.goals.length) o += `<div class="list">${st.goals.map(g => { const k = g.steps.filter(s => s.done).length; return `<div class="coach"><button data-a="goalEdit" data-v="${g.id}" style="text-align:left;width:100%"><b>${esc(g.name)}</b><p>${[g.steps.length ? `${k} of ${g.steps.length} steps done` : 'No steps yet', g.due ? (g.due < t ? 'was due ' : 'due ') + short(g.due) : ''].filter(Boolean).join(', ')}</p></button>${g.steps.map(s => `<label style="display:flex;gap:12px;align-items:center;min-height:44px"><input type="checkbox" style="width:22px;height:22px;accent-color:var(--ink);flex:none" data-c="step" data-g="${g.id}" data-s="${s.id}" ${s.done ? 'checked' : ''}><span ${s.done ? 'class="mute" style="text-decoration:line-through"' : ''}>${esc(s.text)}</span></label>`).join('')}${g.habits.map(H).filter(Boolean).map(h => `<div class="c${h.color}" style="padding:6px 0">${bar(esc(h.name) + ' strength', Math.round(strength(h) * 100), strength(h) * 100, '', 'c' + h.color)}</div>`).join('')}</div>`; }).join('')}</div>`;
  o += `<div class="btns"><button class="btn alt" data-a="goalEdit" data-v="">Add a goal</button></div></section>`;
  o += `<section><h2>Focus timer</h2><p class="sub">Time a session and it is saved to the habit.</p><button class="btn alt" data-a="focus">${st.timer ? 'Open timer' : 'Start a timer'}</button></section>`;
  if (st.settings.game) o += `<section><h2>Level ${p.level}</h2><p class="sub num">${p.xp} points, ${p.hi - p.xp} to the next level. A tick is 10, a full day adds 20.</p><div class="bar"><i style="--w:${Math.round((p.xp - p.lo) / (p.hi - p.lo) * 100)}%"></i></div><div class="badges" style="margin-top:14px">${p.badges.map(b => `<div class="${b.got ? 'got' : ''}"><b>${b.name}</b>${b.got ? 'Earned' : b.how + (b.need > 1 ? `, ${b.have} of ${b.need}` : '')}</div>`).join('')}</div></section>`;
  o += `<section><h2>What the research says</h2><div class="list">${FACTS.map(f => `<div class="coach"><b>${f[0]}</b><p>${f[1]}</p><p class="tiny">${f[2]}</p></div>`).join('')}</div></section>`;
  return o;
};
PAGES.journal = () => {
  let o = topbar('Reviews and notes', '', 1); const it = [];
  for (const w in st.reviews) it.push([w + 'b', `<b>Week of ${short(w)}</b>${[['Went well', 'good'], ['Got in the way', 'hard'], ['Next change', 'next']].filter(x => st.reviews[w][x[1]]).map(x => `<p><span style="color:var(--ink)">${x[0]}:</span> ${esc(st.reviews[w][x[1]])}</p>`).join('')}`]);
  for (const d in st.days) if (st.days[d].note) it.push([d + 'a', `<b>${D3[L.dow(d)]} ${short(d)}</b><p style="white-space:pre-wrap">${esc(st.days[d].note)}</p>`]);
  for (const d in st.notes) for (const k in st.notes[d]) if (H(k)) it.push([d, `<b>${esc(H(k).name)}, ${short(d)}</b><p>${esc(st.notes[d][k])}</p>`]);
  it.sort((a, b) => a[0] < b[0] ? 1 : -1);
  return o + (it.length ? `<div class="list">${it.slice(0, 400).map(x => `<div class="coach">${x[1]}</div>`).join('')}</div>` : '<p class="mute">Notes from your days and reviews collect here.</p>');
};

// ---------- one habit ----------
const planText = h => { const s = h.sched; return s.kind === 'days' ? (s.days.length ? s.days.slice().sort().map(i => D3[i]).join(', ') : 'No days picked') : s.kind === 'week' ? plural(s.times, 'time') + ' a week' : s.kind === 'every' ? 'Every ' + s.every + ' days' : 'Every day'; };
PAGES.habit = p => {
  const h = H(p.id); if (!h) { V.stack.pop(); return TABS[V.tab](); }
  const t = T(), s = streak(h), g = strength(h), ser = L.strengthSeries(st, h, t), age = L.diff(h.created, t) + 1, paused = L.isPaused(h, t);
  const tot = Object.keys(st.log).filter(d => L.isDone(st, h, d)).length, r = L.rate(st, h, L.add(t, -29), t, t);
  let o = topbar(esc(h.name), `<button class="ib" data-a="edit" data-h="${h.id}" aria-label="Edit ${esc(h.name)}">${ic('edit')}</button>`, 1);
  o += `<p class="mute" style="margin:-8px 0 14px">${planText(h)}${L.isUnit(h) ? `, ${h.target} ${esc(h.unit)}` : ''}${paused ? '. Paused' : ''}${h.archived ? '. Archived' : ''}</p>`;
  o += `<div class="hero c${h.color}"><b class="num">${s.cur}</b><span>${s.unit}${s.cur === 1 ? '' : 's'} in a row${s.best > s.cur ? `, best ${s.best}` : s.cur > 1 ? ', your best' : ''}</span><div class="bar"><i style="--w:${s.best ? Math.round(s.cur / s.best * 100) : 0}%;background:var(--c)"></i></div></div>`;
  o += `<div class="facts"><div><b>${r.pct === null ? 'None yet' : pc(r.pct)}</b><span>done in 30 days</span></div><div><b>${tot}</b><span>${h.type === 'quit' ? 'clean days in total' : 'times in total'}</span></div></div>`;
  const cm = V.cal || t.slice(0, 7), a = cm + '-01', lead = (L.dow(a) - st.settings.weekStart + 7) % 7, days = []; let d = L.add(a, -lead); do { days.push(d); d = L.add(d, 1); } while (d.slice(0, 7) <= cm || days.length % 7);
  o += `<section><div style="display:flex;align-items:center"><h2 style="flex:1">${MONTH[mm(a)]} ${yy(a)}</h2><button class="ib" data-a="cal" data-v="-1" aria-label="Month before">${ic('left')}</button><button class="ib" data-a="cal" data-v="1" aria-label="Month after" ${cm >= t.slice(0, 7) ? 'disabled style="opacity:.3"' : ''}>${ic('right')}</button></div><div class="pad" style="padding:8px 6px"><div class="cal">${[0, 1, 2, 3, 4, 5, 6].map(i => `<div class="wd">${D3[(i + st.settings.weekStart) % 7]}</div>`).join('')}${cells(h, days, { wrap: 1, nums: 1, hide: x => x.slice(0, 7) !== cm })}</div></div></section>`;
  o += `<section><h2>Strength ${Math.round(g * 100)}</h2><p class="sub">Day ${age}. ${age < 66 ? 'Most people need about two months, so judge it after day 66.' : g >= .8 ? 'This one runs mostly by itself now.' : 'Keep the reps steady and this climbs.'}</p><div class="pad">${ser.length > 1 ? line(ser.filter((x, i) => ser.length < 200 || i % Math.ceil(ser.length / 200) === 0 || i === ser.length - 1).map(x => ({ x: L.dn(x.d), y: x.v * 100, tip: short(x.d) + ': ' + Math.round(x.v * 100) })), { label: 'Strength over time', min: 0, max: 100, ticks: [0, 50, 100], color: 'var(--c)', cls: 'c' + h.color, h: 130, from: short(h.created), to: 'Today' }) : '<p class="mute">The line starts after your second day.</p>'}</div></section>`;
  if (!L.isWeekly(h)) { const wd = [0, 1, 2, 3, 4, 5, 6].map(() => [0, 0]); for (let i = 0; i < Math.min(age, 180); i++) { const x = L.add(t, -i); if (!L.isDue(h, x) || L.value(st, h, x) === L.REST || (i === 0 && !L.isDone(st, h, x))) continue; wd[L.dow(x)][1]++; wd[L.dow(x)][0] += L.frac(st, h, x); } if (age >= 14) o += `<section><h2>By weekday</h2><div class="pad">${columns([0, 1, 2, 3, 4, 5, 6].map(i => (i + st.settings.weekStart) % 7).map(i => ({ v: wd[i][1] ? wd[i][0] / wd[i][1] : null, tip: wd[i][1] ? `${DAYS[i]}: ${pc(wd[i][0] / wd[i][1])}` : `${DAYS[i]}: no data`, lab: D3[i] })), { label: 'Share done by weekday', h: 110 })}</div></section>`; }
  const um = L.usualMinute(st, h);
  o += `<section><h2>Your plan</h2><div class="list">${[['When and where', h.cue], ['Small version for bad days', h.tiny], ['Why it matters', h.why], ['Reminder', h.remind.join(', ')], ['Usual time', um === null ? '' : 'Around ' + L.hhmm(um)]].filter((x, i) => i < 4 || x[1]).map(x => `<div class="coach"><b>${x[0]}</b><p>${esc(x[1]) || 'Not set'}</p></div>`).join('')}</div><div class="btns"><button class="btn" data-a="edit" data-h="${h.id}">Edit habit</button><button class="btn alt" data-a="focus" data-h="${h.id}">Start timer</button></div></section>`;
  const nt = Object.keys(st.notes).filter(x => st.notes[x][h.id]).sort().reverse();
  if (nt.length) o += `<section><h2>Notes</h2><div class="list">${nt.slice(0, 50).map(x => `<div class="coach"><b>${short(x)}</b><p>${esc(st.notes[x][h.id])}</p></div>`).join('')}</div></section>`;
  o += `<section class="btns"><button class="btn alt" data-a="pause" data-h="${h.id}">${paused ? 'Resume' : 'Pause'}</button><button class="btn alt" data-a="archive" data-h="${h.id}">${h.archived ? 'Bring back' : 'Archive'}</button><button class="btn bad" data-a="del" data-h="${h.id}">Delete habit</button></section><p class="mute small" style="margin-top:8px">Pause for travel or illness. Paused days never count against you.</p>`;
  return o;
};

// ---------- edit a habit ----------
const IDEAS = [
  { name: 'Drink water', type: 'count', target: 8, unit: 'glasses', step: 1, color: 0, cue: 'With every meal and tea', tiny: 'One glass' },
  { name: 'Walk', type: 'time', target: 30, unit: 'min', step: 10, color: 5, part: 'evening', cue: 'After dinner', tiny: 'Walk to the gate' },
  { name: 'Sleep by 11', type: 'check', color: 6, part: 'evening', cue: 'Phone on charge outside the bed at 10:30', tiny: 'Lights off by 11:30' },
  { name: 'Read', type: 'count', target: 10, unit: 'pages', step: 5, color: 1, cue: 'In bed, before the phone', tiny: 'Read 1 page' },
  { name: 'Coding practice', type: 'time', target: 30, unit: 'min', step: 15, color: 2, cue: 'Right after breakfast', tiny: 'Read one problem' },
  { name: 'Learn one AI thing', type: 'check', color: 0, cue: 'With morning tea', tiny: 'Read one post' },
  { name: 'Apply to a job', type: 'check', color: 7, sched: { kind: 'days', days: [1, 2, 3, 4, 5], times: 3, every: 2 }, cue: 'Lunch break', tiny: 'Save one job link' },
  { name: 'No sugar', type: 'quit', color: 4, tiny: 'Skip one sweet' },
  { name: 'No phone in bed', type: 'quit', color: 7, part: 'evening', tiny: 'Phone across the room' },
  { name: 'Log spending', type: 'check', color: 3, part: 'evening', cue: 'After brushing teeth', tiny: 'Write the biggest spend' },
  { name: 'Stretch', type: 'time', target: 10, unit: 'min', step: 5, color: 5, part: 'morning', cue: 'After getting out of bed', tiny: 'Touch your toes once' },
  { name: 'Call family', type: 'check', color: 4, sched: { kind: 'week', days: [], times: 2, every: 2 }, tiny: 'Send one message' }
];
function tinyIdea(n) {
  n = n.toLowerCase();
  const m = [[/book|read/, 'Read 1 page'], [/gym|workout|exercise/, 'Put on gym shoes and do 5 squats'], [/medit/, 'Take 3 slow breaths'], [/backtest/, 'Test 1 trade'], [/trading.*(learn|study)|stock/, 'Watch 5 minutes'], [/channel|video|reel/, 'Write 1 title idea'], [/\bai\b|agent|code|coding/, 'Open the project and change 1 line'], [/walk|run/, 'Step outside for 2 minutes'], [/water/, 'One glass'], [/learn|study/, 'Study for 2 minutes']].find(x => x[0].test(n));
  return m ? m[1] : '';
}
const tinyChip = h => { const t = !h.tiny && tinyIdea(h.name); return t ? `<button class="chip" style="margin-top:8px" data-a="d" data-k="tiny" data-v="${esc(t)}">Use: ${esc(t)}</button>` : ''; };
PAGES.edit = p => {
  const h = V.draft, isNew = !H(h.id), u = L.isUnit(h), s = h.sched;
  let o = topbar(isNew ? 'New habit' : 'Edit habit', '', 1);
  if (isNew && !h.name) o += `<p class="lab">Start from an idea</p><div class="chips">${IDEAS.map((x, i) => `<button class="chip" data-a="idea" data-v="${i}">${x.name}</button>`).join('')}</div>`;
  o += `<label class="f"><span>Name</span><input type="text" id="hname" maxlength="60" data-b="name" value="${esc(h.name)}" placeholder="For example: Read"></label>`;
  o += `<div class="f"><span>Colour</span><div class="swatches">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<button class="c${i}" data-a="d" data-k="color" data-v="${i}" aria-label="Colour ${i + 1}" aria-pressed="${h.color === i}">${h.color === i ? ic('check') : ''}</button>`).join('')}</div></div>`;
  o += `<div class="f"><span>How do you track it?</span><div class="chips">${[['check', 'Done or not'], ['count', 'Count'], ['time', 'Minutes'], ['quit', 'Stay off it']].map(x => `<button class="chip" data-a="d" data-k="type" data-v="${x[0]}" aria-pressed="${h.type === x[0]}">${x[1]}</button>`).join('')}</div>${h.type === 'quit' ? '<small>Tick each day you stayed away from it.</small>' : ''}</div>`;
  if (u) o += `<div class="two"><label class="f"><span>Daily target</span><input type="number" inputmode="decimal" min="0.01" step="any" data-b="target" value="${h.target}"></label><label class="f"><span>Unit</span><input type="text" maxlength="20" data-b="unit" value="${esc(h.unit)}" placeholder="pages"></label></div><label class="f"><span>One tap adds</span><input type="number" inputmode="decimal" min="0.01" step="any" data-b="step" value="${h.step}"></label>`;
  o += `<div class="f"><span>How often?</span><div class="chips">${[['daily', 'Every day'], ['days', 'Some weekdays'], ['week', 'Times a week'], ['every', 'Every few days']].map(x => `<button class="chip" data-a="d" data-k="kind" data-v="${x[0]}" aria-pressed="${s.kind === x[0]}">${x[1]}</button>`).join('')}</div></div>`;
  if (s.kind === 'days') o += `<div class="scale" style="grid-template-columns:repeat(7,1fr);margin-top:10px">${[0, 1, 2, 3, 4, 5, 6].map(i => (i + st.settings.weekStart) % 7).map(i => `<button data-a="d" data-k="wd" data-v="${i}" aria-pressed="${s.days.includes(i)}">${D3[i]}</button>`).join('')}</div>`;
  if (s.kind === 'week') o += `<div class="scale" style="grid-template-columns:repeat(7,1fr);margin-top:10px">${[1, 2, 3, 4, 5, 6, 7].map(i => `<button data-a="d" data-k="times" data-v="${i}" aria-pressed="${s.times === i}">${i}</button>`).join('')}</div>`;
  if (s.kind === 'every') o += `<label class="f"><span>Days between</span><input type="number" inputmode="numeric" min="2" max="365" data-b="every" value="${s.every}"></label>`;
  if (!V.more) return o + `<button class="link" style="margin-top:18px" data-a="more">More options: time of day, cue, small version, reminders</button><div class="savebar"><button class="btn wide" data-a="saveHabit">${isNew ? 'Add habit' : 'Save changes'}</button></div>`;
  o += `<div class="f"><span>Part of the day</span><div class="chips">${PARTS.map(x => `<button class="chip" data-a="d" data-k="part" data-v="${x[0]}" aria-pressed="${h.part === x[0]}">${x[1]}</button>`).join('')}</div></div>`;
  o += `<label class="f"><span>When and where</span><input type="text" maxlength="200" data-b="cue" value="${esc(h.cue)}" placeholder="After I make coffee, at my desk"><small>Tie it to something you already do.</small></label>`;
  if (!u && s.kind !== 'week') o += `<label class="f"><span>Small version for bad days</span><input type="text" maxlength="200" data-b="tiny" value="${esc(h.tiny)}" placeholder="Something that takes two minutes"><small>Doing this keeps your run alive.</small></label><div id="tinyIdea">${tinyChip(h)}</div>`;
  o += `<label class="f"><span>Why it matters</span><input type="text" maxlength="200" data-b="why" value="${esc(h.why)}"></label>`;
  o += `<div class="f"><span>Reminders</span>${h.remind.map((r, i) => `<div style="display:flex;gap:8px;margin-bottom:8px"><input type="time" value="${r}" data-b="remind.${i}" aria-label="Reminder ${i + 1}"><button class="ib" data-a="d" data-k="unremind" data-v="${i}" aria-label="Remove reminder ${i + 1}">${ic('x')}</button></div>`).join('')}${h.remind.length < 6 ? '<button class="btn alt" data-a="d" data-k="remind">Add a reminder</button>' : ''}${info.native ? '' : '<small>After saving, open More and add it to Google Calendar. Your phone rings from there.</small>'}</div>`;
  return o + `<div class="savebar"><button class="btn wide" data-a="saveHabit">${isNew ? 'Add habit' : 'Save changes'}</button></div>`;
};

// ---------- timer ----------
const elapsed = () => { const t = st.timer; return t ? t.elapsed + (t.start ? Date.now() - t.start : 0) : 0; };
const clock = () => { const t = st.timer; let s = t.mins ? Math.ceil((t.mins * 60000 - elapsed()) / 1000) : Math.floor(elapsed() / 1000); s = Math.max(0, s); const h = Math.floor(s / 3600); return (h ? h + ':' + L.pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + L.pad(s % 60); };
function timerBar() {
  const b = $('#tbar'), t = st.timer, on = t && !(top() && top().p === 'focus');
  b.style.display = on ? 'block' : 'none'; if (!on) { b.innerHTML = ''; return; }
  const h = H(t.h); b.innerHTML = `<div class="in"><button class="main" data-a="focus">${h ? esc(h.name) : 'Timer'} <b class="num clk">${clock()}</b></button><button class="ib" data-a="timerPause" aria-label="${t.start ? 'Pause' : 'Resume'} timer">${ic(t.start ? 'rest' : 'play')}</button></div>`;
}
PAGES.focus = p => {
  const t = st.timer; let o = topbar('Focus timer', '', 1);
  if (t) { const h = H(t.h); return o + `<p style="text-align:center;font-size:18px;margin-top:24px">${h ? esc(h.name) : 'No habit linked'}</p><div class="clock clk">${clock()}</div><p class="mute" style="text-align:center">${t.start ? (t.mins ? 'left of ' + t.mins + ' min' : 'so far') : 'Paused'}</p><div class="btns" style="justify-content:center;margin-top:34px"><button class="btn" data-a="timerPause">${t.start ? 'Pause' : 'Resume'}</button><button class="btn alt" data-a="timerStop">Finish and save</button><button class="btn bad" data-a="timerDrop">Discard</button></div>`; }
  if (V.fh === undefined || p.id) { V.fh = p.id || V.fh || ''; p.id = ''; }
  o += `<div class="lab">What are you working on?</div><div class="chips">${active().map(h => `<button class="chip" data-a="fh" data-v="${h.id}" aria-pressed="${V.fh === h.id}">${esc(h.name)}</button>`).join('')}<button class="chip" data-a="fh" data-v="" aria-pressed="${!V.fh}">Something else</button></div>`;
  return o + `<div class="lab" style="margin-top:22px">How long?</div><div class="chips">${[15, 25, 45, 60, 90].map(m => `<button class="btn alt" data-a="timerStart" data-v="${m}">${m} min</button>`).join('')}<button class="btn alt" data-a="timerStart" data-v="0">Count up</button></div><p class="mute small" style="margin-top:16px">You can lock the phone. ${info.native ? 'You get a notification when time is up.' : 'The clock keeps going.'}</p>`;
};
function endTimer(auto) {
  const t = st.timer; if (!t) return;
  const min = Math.round((t.mins ? Math.min(elapsed(), t.mins * 60000) : elapsed()) / 60000), h = H(t.h);
  const endAt = auto && t.start ? t.start + t.mins * 60000 - t.elapsed : Date.now(), d = L.todayStr(st, endAt - min * 60000); // a session past midnight belongs to the day it began
  st.timer = null;
  if (min >= 1) { st.focus.push({ d, h: t.h, m: min }); if (h && h.type === 'time') L.setValue(st, h, d, Math.max(0, L.value(st, h, d)) + min, nowMin(d)); }
  if (top() && top().p === 'focus') V.stack.pop();
  commit(); buzz(auto ? [200, 100, 200] : 12);
  if (min >= 1 && h && !L.isUnit(h) && !L.isDone(st, h, d)) sheet(`<h2>${dur(min)} on ${esc(h.name)}</h2><p class="mute">Tick it for ${d === T() ? 'today' : short(d)}?</p><div class="btns"><button class="btn" data-a="timerTick" data-h="${h.id}" data-d="${d}">Tick it</button><button class="btn alt" data-a="close">Not yet</button></div>`);
  else toast(min >= 1 ? 'Saved ' + dur(min) : 'Under a minute, so nothing was saved');
}
setInterval(() => { const t = st && st.timer; if (!t || document.hidden) return; if (t.mins && t.start && elapsed() >= t.mins * 60000) { sync(); return endTimer(true); } document.querySelectorAll('.clk').forEach(e => { e.textContent = clock(); }); }, 500);

// ---------- More ----------
TABS.more = () => {
  const s = st.settings, arch = st.habits.filter(h => h.archived);
  const item = (a, n, sub, x) => `<button data-a="${a}" ${x || ''}><span style="flex:1">${n}${sub ? `<small>${sub}</small>` : ''}</span>${ic('right')}</button>`;
  const line2 = (n, ctl, sub) => `<label class="row" style="padding-left:14px"><div class="main"><b style="font-weight:500">${n}</b>${sub ? `<span>${sub}</span>` : ''}</div>${ctl}</label>`;
  let o = topbar('More');
  o += `<h2>Backup and new phone</h2><p class="sub">Your data is one small file. Move it anywhere, on any phone or laptop.</p><div class="list menu" style="padding:0 14px">`;
  if (info.native) o += item('linkBackup', info.linked ? 'Automatic backup is on' : 'Set up automatic backup', info.linked ? `${esc(info.linked)}. ${info.linkErr ? 'Last try failed. Tap to pick the file again.' : info.linkAt ? 'Last saved ' + ago(info.linkAt) : 'Saves when you leave the app.'}` : 'Pick Google Drive or a folder once. It saves by itself after that.') + (info.linked ? item('unlink', 'Turn off automatic backup') : '') + item('share', 'Send backup file', 'WhatsApp, email, Drive or any app');
  if (WEB) o += item('syncSheet', S.cfg ? 'Sync is on' : 'Sync with your GitHub', S.cfg ? (S.err ? esc(S.err) : S.at ? 'Last synced ' + ago(S.at) : 'First sync is running') : 'Same data on phone and laptop. A new phone gets everything back') + (S.cfg ? item('syncNow', 'Sync now') : '');
  if (WEB) o += item('shareWeb', 'Send backup file', 'WhatsApp, email, Drive or any app') + (DEMO ? '' : item('snapsWeb', 'Go back to an earlier day', 'A spare copy of each of the last 14 days, kept on this device'));
  o += item('export', 'Save backup file', s.lastExport ? 'Last saved ' + short(s.lastExport) : '') + item('import', 'Restore from a backup', 'Use this on your new phone') + (info.native ? item('snaps', 'Go back to an earlier day', 'The app keeps a copy of the last 14 days it was used') : '') + item('csv', 'Export as spreadsheet', 'CSV file for Excel or Google Sheets') + item('report', 'Copy a report', 'Plain text. Paste it into any AI chat for advice, if you want') + '</div>';
  o += `<section><h2>${info.native ? 'Reminders and widget' : 'Reminders and home screen'}</h2><div class="list">`;
  if (info.native) {
    if (!info.notif) o += line2('Notifications are off', '<button class="btn" data-a="askNotif">Turn on</button>');
    o += line2('Evening nudge', swt('set', s.nudgeOn, 'Evening nudge', 'data-k="nudgeOn"'), 'Only if something is still open') + (s.nudgeOn ? line2('Nudge time', `<input type="time" style="width:146px" data-c="set" data-k="nudge" value="${s.nudge}" aria-label="Nudge time">`) : '');
    o += line2('Weekly review', swt('set', s.reviewOn, 'Weekly review reminder', 'data-k="reviewOn"'), `${DAYS[s.reviewDay]} at ${s.reviewTime}`) + (s.reviewOn ? line2('Review day', `<select style="width:146px" data-c="set" data-k="reviewDay" aria-label="Review day">${DAYS.map((d, i) => `<option value="${i}" ${i === s.reviewDay ? 'selected' : ''}>${d}</option>`).join('')}</select>`) + line2('Review time', `<input type="time" style="width:146px" data-c="set" data-k="reviewTime" value="${s.reviewTime}" aria-label="Review time">`) : '');
    o += '</div><div class="list menu" style="padding:0 14px;margin-top:10px">' + item('widgets', 'Home screen widgets', 'Tick habits without opening the app') + (info.notif ? item('testNotif', 'Send a test notification') : '') + (info.battery ? '' : item('battery', 'Reminders late or missing?', 'Let the app run without battery limits')) + '</div></section>';
  } else o += '</div><div class="list menu" style="padding:0 14px">' + item('calSheet', 'Reminders in Google Calendar', 'Your phone rings even when this app is closed') + (WEB && !standalone() ? item('install', 'Put it on your home screen', 'Opens full screen and works offline') : '') + '</div></section>';
  o += `<section><h2>Settings</h2><div class="list"><div class="row" style="padding-left:14px;flex-wrap:wrap"><b style="font-weight:500;flex:1 1 100%">Theme</b><div style="flex:1">${segm('theme', [['auto', 'Same as phone'], ['light', 'Light'], ['dark', 'Dark']], s.theme)}</div></div>`;
  o += `<div class="row" style="padding-left:14px;flex-wrap:wrap"><b style="font-weight:500;flex:1 1 100%">Week starts on</b><div style="flex:1">${segm('ws', [[0, 'Sunday'], [1, 'Monday']], s.weekStart)}</div></div>`;
  const sel = (k, opts) => `<select style="width:146px" data-c="set" data-k="${k}" aria-label="${k}">${opts.map(([v, n]) => `<option value="${v}" ${v === s[k] ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  o += line2('Rest days a month', sel('rests', [0, 1, 2, 3, 4, 5, 6, 8, 10].map(x => [x, x])), 'For each habit') + line2('A new day starts at', sel('dayEnd', [[0, 'Midnight'], [1, '1 am'], [2, '2 am'], [3, '3 am'], [4, '4 am'], [5, '5 am']]), 'Useful if you sleep late') + line2('Points and badges', swt('set', s.game, 'Points and badges', 'data-k="game"')) + '</div></section>';
  if (arch.length) o += `<section><h2>Archived habits</h2><div class="list menu" style="padding:0 14px">${arch.map(h => item('habit', esc(h.name), '', `data-h="${h.id}"`)).join('')}</div></section>`;
  o += `<section class="btns"><button class="btn alt" data-a="arrange">Edit or delete habits</button><button class="btn bad" data-a="wipe">Erase everything</button></section>`;
  return o + `<section class="mute small"><p>Daily Grid ${esc(info.version || 'for browser')}. ${info.native ? 'The app has no internet access at all. Your data stays on this phone and in the backups you make.' : S.cfg ? 'Your data stays on this device and in your own private GitHub repo.' : 'Your data stays in this browser. Clearing browser data erases it, so turn on sync or save a backup.'} No account, no subscription.</p></section>`;
};
const ago = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? plural(m, 'minute') + ' ago' : m < 1440 ? plural(Math.round(m / 60), 'hour') + ' ago' : plural(Math.round(m / 1440), 'day') + ' ago'; };

// ---------- sheets and toast ----------
let sheetOpen = false, sheetFrom = null, sheetSel = '';
function sheet(html) {
  if (!sheetOpen || !$('#toast button')) $('#toast').style.display = 'none';
  if (!sheetOpen) { sheetFrom = document.activeElement; sheetSel = sheetFrom ? focusSel(sheetFrom) : ''; }
  $('#sheet').innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shd" tabindex="-1">${html.replace('<h2>', '<h2 id="shd">')}</div>`;
  $('#shade').style.display = 'block'; $('#app').inert = true; sheetOpen = true; guard(); $('.sheet').focus({ preventScroll: true });
}
function closeSheet() {
  if ($('#rGood')) V.rDraft = { w: V.rw, good: $('#rGood').value, hard: $('#rHard').value, next: $('#rNext').value };
  const was = sheetOpen; $('#sheet').innerHTML = ''; $('#shade').style.display = 'none'; $('#app').inert = false; sheetOpen = false; V.d2 = null;
  if (was) { const f = sheetFrom && sheetFrom.isConnected ? sheetFrom : sheetSel && document.querySelector(sheetSel); if (f) f.focus({ preventScroll: true }); }
}
let toastT;
function toast(msg, undo) { const e = $('#toast'); e.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-a="undo">Undo</button>' : ''}`; e.style.display = 'flex'; clearTimeout(toastT); toastT = setTimeout(() => { e.style.display = 'none'; }, undo ? 6000 : 3000); }
const confirmSheet = (title, text, label, a, x) => sheet(`<h2>${title}</h2><p class="mute">${text}</p><div class="btns"><button class="btn" data-a="${a}" ${x || ''}>${label}</button><button class="btn alt" data-a="close">Cancel</button></div>`);
const buzz = ms => { if (N) N.buzz(); else if (navigator.vibrate) try { navigator.vibrate(ms || 12); } catch (e) {} };

function menuSheet(h, d) {
  const u = L.isUnit(h), v = L.value(st, h, d), left = st.settings.rests - L.restsUsed(st, h, d), t = T();
  const it = (a, i, n, s) => `<button data-a="${a}" data-h="${h.id}" data-d="${d}">${ic(i)}<span style="flex:1">${n}${s ? `<small>${s}</small>` : ''}</span></button>`;
  sheet(`<h2>${esc(h.name)}</h2><p class="mute">${d === t ? 'Today' : D3[L.dow(d)] + ' ' + short(d)}${h.cue ? '. ' + esc(h.cue) : ''}</p>
  ${u ? `<form data-f="setNum" data-h="${h.id}" data-d="${d}" class="f" style="margin-top:14px"><span>${h.unit ? 'How many ' + esc(h.unit) + '?' : 'Amount'}</span><div style="display:flex;gap:8px"><input type="number" inputmode="decimal" min="0" step="any" id="numIn" value="${v > 0 ? v : ''}" placeholder="Target ${L.target(h, d)}"><button class="btn">Save</button></div></form>` : ''}
  <div class="menu" style="margin-top:10px">${L.isDone(st, h, d) ? '' : it('mDone', 'check', u ? `Reached ${L.target(h, d)} ${esc(h.unit)}` : h.type === 'quit' ? 'Stayed off it' : 'Done')}${u || L.isWeekly(h) || v === L.TINY ? '' : it('mTiny', 'half', 'Small version done', h.tiny ? esc(h.tiny) : 'Keeps the run alive')}${v === L.REST || L.isWeekly(h) ? '' : it('mRest', 'rest', 'Rest day', left > 0 ? plural(left, 'rest day') + ' left this month' : 'None left this month')}${v ? it('mClear', 'x', 'Clear this day') : ''}${it('mNote', 'note', st.notes[d] && st.notes[d][h.id] ? 'Edit note' : 'Add a note', st.notes[d] ? esc(st.notes[d][h.id] || '') : '')}${d === t && h.type !== 'quit' ? it('mTimer', 'play', 'Start a timer') : ''}${it('mOpen', 'open', 'History and plan')}${it('edit', 'edit', 'Edit habit')}${it('del', 'bin', 'Delete habit')}</div>`);
}
function arrangeSheet() { const a = active(); sheet(`<h2>Your habits</h2><p class="mute">${a.length ? 'Tap a name to edit it.' : 'Nothing here yet.'}</p><div class="menu" style="margin-top:8px">${a.map((h, k) => `<div class="row c${h.color}" style="padding:4px 0;gap:0"><i style="width:5px;height:30px;border-radius:3px;background:var(--c);margin-right:10px;flex:none"></i><button class="main" style="border:0;gap:0" data-a="edit" data-h="${h.id}"><b style="width:100%">${esc(h.name)}</b>${L.isPaused(h, T()) ? '<span style="width:100%">Paused</span>' : ''}</button><button class="ib" style="width:38px;border:0;justify-content:center" data-a="move" data-h="${h.id}" data-v="-1" aria-label="Move ${esc(h.name)} up" ${k ? '' : 'disabled'}>${ic('up')}</button><button class="ib" style="width:38px;border:0;justify-content:center" data-a="move" data-h="${h.id}" data-v="1" aria-label="Move ${esc(h.name)} down" ${k < a.length - 1 ? '' : 'disabled'}>${ic('down')}</button><button class="ib" style="width:38px;border:0;justify-content:center" data-a="pause" data-h="${h.id}" data-re="1" aria-label="${L.isPaused(h, T()) ? 'Resume' : 'Pause'} ${esc(h.name)}">${ic(L.isPaused(h, T()) ? 'play' : 'rest')}</button><button class="ib" style="width:38px;border:0;justify-content:center;color:var(--bad)" data-a="del" data-h="${h.id}" aria-label="Delete ${esc(h.name)}">${ic('bin')}</button></div>`).join('')}</div><p class="mute small" style="margin-top:8px">The two bars pause a habit without losing its history.</p><div class="btns"><button class="btn" data-a="new">Add habit</button><button class="btn alt" data-a="close">Done</button></div>`); }
function goalSheet() {
  const g = V.d2;
  sheet(`<h2>${st.goals.some(x => x.id === g.id) ? 'Edit goal' : 'New goal'}</h2><label class="f"><span>Goal</span><input type="text" maxlength="100" data-g2="name" value="${esc(g.name)}" placeholder="Get a better role"></label><label class="f"><span>Finish by</span><input type="date" data-g2="due" value="${g.due}"></label>
  <div class="f"><span>Steps</span>${g.steps.map((s, i) => `<div style="display:flex;gap:8px;margin-bottom:8px"><input type="text" maxlength="200" data-g2="s${i}" value="${esc(s.text)}" aria-label="Step ${i + 1}"><button class="ib" data-a="gStepX" data-v="${i}" aria-label="Remove step ${i + 1}">${ic('x')}</button></div>`).join('')}<button class="btn alt" data-a="gStep">Add a step</button></div>
  <div class="f"><span>Habits that help</span><div class="chips">${active().map(h => `<button class="chip" data-a="gHabit" data-h="${h.id}" aria-pressed="${g.habits.includes(h.id)}">${esc(h.name)}</button>`).join('')}</div></div>
  <div class="btns" style="margin-top:22px"><button class="btn" data-a="gSave">Save goal</button><button class="btn alt" data-a="close">Cancel</button>${st.goals.some(x => x.id === g.id) ? '<button class="btn bad" data-a="gDel">Delete goal</button>' : ''}</div>`);
}
// Early in a week, if last week has no review yet, the review is about last week.
function reviewWeek() { const t = T(), w = L.weekStart(st, t), lw = L.add(w, -7), first = active().reduce((m, h) => h.created < m ? h.created : m, t); return L.diff(w, t) <= 2 && !st.reviews[lw] && !st.reviews[w] && first < w ? lw : w; }
function reviewSheet(wk) {
  const t = T(), w = typeof wk === 'string' ? wk : reviewWeek(), end = L.add(w, 6) < t ? L.add(w, 6) : t, r = V.rDraft && V.rDraft.w === w ? V.rDraft : st.reviews[w] || {}, sm = L.weekSummary(st, w, t); V.rw = w;
  const line = sm.pct === null ? 'Nothing logged yet.' : `${pc(sm.pct)} of your plan done${sm.prev === null ? '' : sm.pct > sm.prev + 0.04 ? `, up from ${pc(sm.prev)}` : sm.pct < sm.prev - 0.04 ? `, down from ${pc(sm.prev)}` : ', about the same as the week before'}.${sm.best ? ` Best: ${esc(sm.best.h.name)}.` : ''}${sm.worst ? ` Slipped: ${esc(sm.worst.h.name)}.` : ''}`;
  sheet(`<h2>${w < L.weekStart(st, t) ? 'Last week' : 'This week'}, from ${short(w)}</h2><p class="mute">${line}</p><div class="bars" style="margin-top:14px">${active().map(h => ({ h, r: L.rate(st, h, w, end, t) })).filter(x => x.r.pct !== null).map(({ h, r }) => bar(esc(h.name), pc(r.pct), r.pct * 100, '', 'c' + h.color)).join('')}</div>
  <label class="f"><span>What went well?</span><textarea id="rGood" maxlength="2000">${esc(r.good)}</textarea></label><label class="f"><span>What got in the way?</span><textarea id="rHard" maxlength="2000">${esc(r.hard)}</textarea></label><label class="f"><span>One change for the coming week</span><textarea id="rNext" maxlength="300">${esc(r.next)}</textarea><small>It stays at the top of Today for the week.</small></label>
  <div class="btns"><button class="btn" data-a="rSave">Save review</button><button class="btn alt" data-a="close">Cancel</button></div>`);
}

// ---------- web only: install, calendar, sync ----------
const WEB = !N && (DEMO || location.protocol !== 'file:');
let installEv = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const rrule = h => h.sched.kind === 'days' ? 'FREQ=WEEKLY;BYDAY=' + h.sched.days.slice().sort().map(i => BY[i]).join(',') : h.sched.kind === 'every' ? 'FREQ=DAILY;INTERVAL=' + h.sched.every : 'FREQ=DAILY';
const nextDue = h => { let d = T(); for (let i = 0; i < 366 && !L.isDue(h, d); i++) d = L.add(d, 1); return d; };
function calLink(title, time, rule, day, note) {
  const f = x => day.replace(/-/g, '') + 'T' + x.replace(':', '') + '00', m = Math.min(1439, +time.slice(0, 2) * 60 + +time.slice(3) + 10);
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + f(time) + '/' + f(L.hhmm(m)) + '&ctz=' + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone) + '&recur=' + encodeURIComponent('RRULE:' + rule) + '&details=' + encodeURIComponent((note ? note + '\n\n' : '') + (WEB && !DEMO ? location.origin + location.pathname : ''));
}
const calRow = (n, sub, href) => `<a class="mrow" target="_blank" rel="noopener" href="${esc(href)}"><span style="flex:1">${esc(n)}<small>${esc(sub)}</small></span>${ic('right')}</a>`;
// On name.github.io the repo is most likely name/daily-grid-data, so it is filled in. Nothing personal is written in the code.
const guessRepo = () => { const m = !DEMO && location.hostname.match(/^([\w-]+)\.github\.io$/i); return m ? m[1] + '/daily-grid-data' : ''; };
const syncForm = repo => `<h2>Sync with your GitHub</h2><p class="mute">Your data goes into one file in a private repo that only you can see. Free, no subscription.</p><ol class="steps"><li><a target="_blank" rel="noopener" href="https://github.com/new?name=daily-grid-data&visibility=private">Make a private repo</a> named daily-grid-data. Skip this if you have one.</li><li><a target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new?name=Daily+Grid&description=Habit+tracker+sync&contents=write&expires_in=366">Make a token</a>. Expiration: 1 year. Repository access: Only select repositories, then pick that repo. Contents is already set to Read and write. Tap Generate token and copy it.</li><li>Paste the token here. Check the repo name.</li></ol><form data-f="sync"><label class="f"><span>Repo</span><input type="text" id="sRepo" autocapitalize="off" autocomplete="off" spellcheck="false" ${DEMO ? 'disabled' : ''} placeholder="yourname/daily-grid-data" value="${esc(repo || guessRepo())}"></label><label class="f"><span>Token</span><input type="password" id="sTok" autocomplete="off" ${DEMO ? 'disabled' : ''} placeholder="github_pat_..."><small>Saved only on this device. It never goes into backups.</small></label><div class="btns"><button class="btn">Connect</button><button type="button" class="btn alt" data-a="close">Cancel</button></div></form>`;
const S = {
  cfg: null, at: 0, err: '', t: 0, busy: null, again: false, skips: 0,
  init() { if (!WEB) return; try { const c = JSON.parse(LS().getItem(KEY + '-sync')); if (c && c.repo && c.token) { this.cfg = { repo: c.repo, token: c.token }; this.at = c.at || 0; this.err = c.err || ''; } } catch (e) {} },
  keep() { try { LS().setItem(KEY + '-sync', JSON.stringify(Object.assign({ at: this.at, err: this.err }, this.cfg))); } catch (e) {} },
  // The last joined copy stays, so turning sync on again does not bring back things deleted meanwhile.
  off() { clearTimeout(this.t); this.cfg = null; this.at = 0; this.err = ''; try { LS().removeItem(KEY + '-sync'); } catch (e) {} },
  soon() { clearTimeout(this.t); this.t = setTimeout(() => this.run(), 6000); },
  async api(cfg, path, o) { return fetch('https://api.github.com/repos/' + cfg.repo + path, Object.assign({ cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + cfg.token } }, o)); },
  say: s => s === 401 ? 'The token is wrong or has expired. Make a new one.' : s === 403 ? 'The token may not write to this repo. Set Contents to Read and write.' : s === 404 ? 'Repo not found, or the token has no access to it.' : 'GitHub answered with error ' + s + '. It will try again.',
  async connect(repo, token) {
    const cfg = { repo, token }; let q; try { q = await this.api(cfg, ''); } catch (e) { return 'No internet. Try again when you are online.'; }
    if (!q.ok) return this.say(q.status); if (!(await q.json()).private) return 'That repo is public. Use a private one.';
    if (LS().getItem(KEY + '-base-repo') !== repo) try { LS().removeItem(KEY + '-base'); LS().removeItem(KEY + '-shas'); } catch (e) {}
    const old = this.cfg; this.cfg = cfg; this.err = ''; await this.run(); if (this.err) { const e = this.err; if (old) { this.cfg = old; this.keep(); } else this.off(); return e; }
    this.keep();
  },
  run() { if (!this.cfg) return Promise.resolve(); if (this.busy) { this.again = true; return this.busy; } clearTimeout(this.t); const was = this.err; this.busy = this.go().catch(() => {}).then(() => { this.busy = null; this.keepIf(); if (was !== this.err) quietRender(); if (this.again) { this.again = false; return this.run(); } }); return this.busy; },
  keepIf() { if (this.cfg && LS().getItem(KEY + '-sync')) this.keep(); },
  shas() { try { const a = JSON.parse(LS().getItem(KEY + '-shas')); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
  seen(sha) { const a = this.shas().filter(x => x !== sha); a.push(sha); try { LS().setItem(KEY + '-shas', JSON.stringify(a.slice(-30))); } catch (e) {} },
  async go() {
    const cfg = this.cfg, F = '/contents/daily-grid.json';
    for (let n = 0; n < 4; n++) {
      let q; try { q = await this.api(cfg, F); } catch (e) { return; } // offline: try later, say nothing
      let remote = null, sha;
      if (q.ok) {
        const j = await q.json(); sha = j.sha; let b = j.content;
        // GitHub sometimes answers with an older copy for a short while. Never join with one we already moved past.
        const known = this.shas(); if (known.includes(sha) && known[known.length - 1] !== sha && ++this.skips <= 5) { this.soon(); return; } this.skips = 0;
        if (!b && j.size) { const g = await this.api(cfg, '/git/blobs/' + sha); if (!g.ok) { this.err = this.say(g.status); return; } b = (await g.json()).content; }
        try { const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob((b || '').replace(/\s/g, '')), c => c.charCodeAt(0)))); if (raw && raw.v > L.DATA_V) { this.err = 'Another device has a newer Daily Grid. Close and open this app twice to update it.'; return; } remote = L.clean(raw); } catch (e) { this.err = 'The file in your repo is damaged. Delete daily-grid.json in your repo and this device writes it again.'; return; }
      } else if (q.status !== 404) { this.err = this.say(q.status); return; }
      if (this.cfg !== cfg) return;
      let base = null; try { base = L.clean(JSON.parse(LS().getItem(KEY + '-base'))); } catch (e) {}
      if (!base && remote && !L.isBlank(st)) sameNames(st, remote); // first connect with data on both sides: one Gym, not two
      const next = !remote ? st : L.isBlank(st) ? remote : /* an empty device never empties the repo */ L.merge(base, st, remote);
      if (!L.sameData(next, st)) { next.rev = st.rev + 1; st = next; memo = {}; try { LS().setItem(KEY, JSON.stringify(st)); } catch (e) { this.err = 'This device is out of space. Free some space, then sync again.'; return; } theme(); quietRender(); }
      const text = JSON.stringify(st);
      if (!remote || !L.sameData(st, remote)) {
        // Look again before every save: the repo may have been made public since.
        let k; try { k = await this.api(cfg, ''); } catch (e) { return; } if (!k.ok) { this.err = this.say(k.status); return; } if (!(await k.json()).private) { this.err = 'Your repo is public now, so sync stopped. Make it private again on GitHub.'; return; } if (this.cfg !== cfg) return;
        let bin = ''; const u = new TextEncoder().encode(text); for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
        let w; try { w = await this.api(cfg, F, { method: 'PUT', body: JSON.stringify(Object.assign({ message: 'Daily Grid ' + T(), content: btoa(bin) }, sha ? { sha } : {})) }); } catch (e) { return; }
        if (w.status === 409 || w.status === 422) continue; // the other device saved first: read again and join
        if (!w.ok) { this.err = this.say(w.status); return; }
        try { const k = await w.json(); if (k && k.content && k.content.sha) this.seen(k.content.sha); } catch (e) {}
      } else if (sha) this.seen(sha);
      try { LS().setItem(KEY + '-base', text); LS().setItem(KEY + '-base-repo', cfg.repo); } catch (e) { this.err = 'This device is out of space. Free some space, then sync again.'; return; }
      this.at = Date.now(); this.err = ''; if (V.tab === 'more' && !top()) quietRender(); return;
    }
    this.err = 'Another device keeps saving. It will try again.';
  }
};
// First connect with data on both sides: a habit with the same name is the same habit.
function sameNames(a, b) {
  const key = h => h.name.trim().toLowerCase(), far = new Map(b.habits.map(h => [key(h), h.id]));
  for (const h of a.habits) {
    const to = far.get(key(h)); if (!to || to === h.id || a.habits.some(x => x.id === to)) continue;
    const from = h.id; h.id = to;
    for (const k of ['log', 'at', 'notes']) for (const d in a[k]) if (from in a[k][d]) { a[k][d][to] = a[k][d][from]; delete a[k][d][from]; }
    a.goals.forEach(g => { g.habits = g.habits.map(x => x === from ? to : x); }); a.focus.forEach(f => { if (f.h === from) f.h = to; });
    if (a.timer && a.timer.h === from) a.timer.h = to; a.settings.main = a.settings.main.map(x => x === from ? to : x);
  }
}
const typing = () => { const e = document.activeElement; return e && /INPUT|TEXTAREA|SELECT/.test(e.tagName); };
const quietRender = () => { if (!V.draft && !sheetOpen && !typing()) render(); };

// ---------- spare copy on this device ----------
// A second copy in IndexedDB, plus one copy per day for the last 14 days. If browser storage is cleared
// but IndexedDB survives (or the other way round), the data comes back.
const Safe = {
  db: null, last: '', t: 0,
  open() { if (this.db || DEMO || N || !window.indexedDB) return Promise.resolve(this.db); return new Promise(ok => { try { const r = indexedDB.open('dailygrid', 1); r.onupgradeneeded = () => r.result.createObjectStore('copies'); r.onsuccess = () => { this.db = r.result; ok(this.db); }; r.onerror = () => ok(null); } catch (e) { ok(null); } }); },
  tx(mode, f) { return this.open().then(db => db && new Promise(ok => { try { const t = db.transaction('copies', mode), s = t.objectStore('copies'), r = f(s); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => ok(null); } catch (e) { ok(null); } })); },
  keep(s) { if (DEMO || N) return; this.last = s; clearTimeout(this.t); this.t = setTimeout(() => this.write(), 1500); },
  write() {
    const s = this.last, day = 'day-' + T(); if (!s) return;
    this.tx('readwrite', o => { o.put(s, 'latest'); o.put(s, day); const r = o.getAllKeys(); r.onsuccess = () => r.result.filter(k => String(k).startsWith('day-')).sort().slice(0, -14).forEach(k => o.delete(k)); return r; });
  },
  get(k) { return this.tx('readonly', o => o.get(k)); },
  list() { return this.tx('readonly', o => o.getAllKeys()).then(a => (a || []).filter(k => String(k).startsWith('day-')).map(k => k.slice(4)).sort().reverse()); },
  // On start: if this browser lost its main copy, take the spare one.
  check() {
    if (DEMO || N) return;
    this.get('latest').then(s => {
      if (!s) { this.keep(JSON.stringify(st)); return; }
      let c; try { c = L.clean(JSON.parse(s)); } catch (e) { return; }
      if (lost && L.isBlank(st) && !L.isBlank(c)) { st = c; memo = {}; try { LS().setItem(KEY, s); } catch (e) {} this.keep(s); theme(); render(); toast('Your data was missing here, so the spare copy on this device was put back.'); }
    });
  }
};

// ---------- files ----------
const fileName = ext => 'daily-grid-' + T() + '.' + ext;
function download(name, mime, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const out = (name, mime, text) => DEMO ? toast('Saving files works in the real app, not in this demo.') : N ? N.exportFile(name, mime, text) : download(name, mime, text);
function gotFile(text) {
  let s; try { s = L.clean(JSON.parse(text)); } catch (e) { return toast(e instanceof SyntaxError ? 'This file is not a Daily Grid backup.' : e.message); }
  V.incoming = s; const n = Object.keys(s.log).length;
  confirmSheet('Restore this backup?', `${plural(s.habits.length, 'habit')} and ${plural(n, 'day')} of ticks${s.updated ? ', saved ' + ago(s.updated) : ''}. It replaces what is in the app now${S.cfg ? ', and on your other devices at the next sync' : ''}. You can undo right after.`, 'Restore', 'doRestore');
}

// ---------- actions ----------
const A = {
  tab(e) { V.tab = e.v; V.stack = []; V.day = null; V.cal = null; V.allCoach = false; lastView = ''; render(); }, back, close: closeSheet, page: e => go(e.v),
  day(e) { V.day = e.v; render(); },
  tap(e, el) { L.tap(st, H(e.h), e.d, nowMin(e.d)); after(e); },
  gridtap(e) { const h = H(e.h), v = L.value(st, h, e.d); if (L.isUnit(h) && v > 0) return menuSheet(h, e.d); L.toggleFull(st, h, e.d, nowMin(e.d)); after(e); },
  menu: e => menuSheet(H(e.h), e.d),
  mDone(e) { closeSheet(); L.setValue(st, H(e.h), e.d, L.target(H(e.h), e.d), nowMin(e.d)); after(e); },
  mTiny(e) { closeSheet(); L.setValue(st, H(e.h), e.d, L.TINY); after(e); },
  mRest(e) { const h = H(e.h); if (L.restsUsed(st, h, e.d) >= st.settings.rests) return toast('No rest days left this month. Pause the habit for a longer break.'); closeSheet(); L.setValue(st, h, e.d, L.REST); after(e); },
  mClear(e) { closeSheet(); L.setValue(st, H(e.h), e.d, 0); commit(); },
  mNote(e) { const v = (st.notes[e.d] || {})[e.h] || ''; sheet(`<h2>Note for ${esc(H(e.h).name)}</h2><form data-f="note" data-h="${e.h}" data-d="${e.d}"><textarea id="noteIn" maxlength="2000" style="margin-top:12px" aria-label="Note">${esc(v)}</textarea><div class="btns"><button class="btn">Save note</button></div></form>`); $('#noteIn').focus(); },
  mTimer(e) { closeSheet(); go('focus', e.h); }, mOpen(e) { closeSheet(); if (top() && top().p === 'habit') return; go('habit', e.h); },
  habit(e) { V.cal = null; go('habit', e.h); }, cal(e) { const a = (V.cal || T().slice(0, 7)) + '-15'; V.cal = L.add(a, 30 * +e.v).slice(0, 7); render(); },
  gridMode(e) { V.gridMode = e.v; lastView = ''; render(); }, gridNow() { V.gridAt = null; lastView = ''; render(); },
  gridMove(e) { const a = V.gridAt || T(); V.gridAt = V.gridMode === 'week' ? L.add(a, 7 * e.v) : L.add(a.slice(0, 8) + '15', 30 * e.v); if (V.gridAt > T()) V.gridAt = null; lastView = ''; render(); },
  range(e) { V.range = +e.v; render(); }, allCoach() { V.allCoach = true; render(); },
  new() { const used = active().map(h => h.color), c = [0, 1, 2, 3, 4, 5, 6, 7].find(i => !used.includes(i)); V.draft = V.keep && !H(V.keep.id) ? V.keep : L.habit({ name: '', color: c === undefined ? st.habits.length % 8 : c, created: T() }); V.keep = null; V.more = false; closeSheet(); go('edit'); const nb = $('#hname'); if (nb && !nb.value) nb.focus(); },
  edit(e) { closeSheet(); V.draft = JSON.parse(JSON.stringify(H(e.h))); V.more = true; go('edit'); },
  idea(e) { const c = V.draft; V.draft = L.habit(Object.assign({}, JSON.parse(JSON.stringify(IDEAS[e.v])), { id: c.id, color: c.color, created: T() })); render(); },
  d(e) {
    const h = V.draft, v = e.v;
    if (e.k === 'color') h.color = +v; else if (e.k === 'type') { h.type = v; if (v === 'time') { h.unit = 'min'; if (h.target <= 1) { h.target = 30; h.step = 10; } } if (v === 'count' && (h.target <= 1 || h.unit === 'min')) { h.target = 8; h.step = 1; h.unit = h.unit === 'min' ? '' : h.unit; } }
    else if (e.k === 'kind') h.sched.kind = v; else if (e.k === 'wd') { const i = h.sched.days.indexOf(+v); i < 0 ? h.sched.days.push(+v) : h.sched.days.splice(i, 1); } else if (e.k === 'times') h.sched.times = +v;
    else if (e.k === 'remind') h.remind.push(h.part === 'morning' ? '08:00' : h.part === 'afternoon' ? '14:00' : '20:00'); else if (e.k === 'unremind') h.remind.splice(+v, 1); else h[e.k] = v;
    render();
  },
  saveHabit() {
    const h = V.draft; h.name = h.name.trim(); if (!h.name) { toast('Give the habit a name'); return $('#hname').focus(); }
    if (h.sched.kind === 'days' && !h.sched.days.length) return toast('Pick at least one weekday');
    if (L.isUnit(h)) { if (!(h.target > 0)) return toast('Set a target above zero'); if (!(h.step > 0)) h.step = 1; }
    if (!(h.sched.every >= 1)) h.sched.every = 2; h.remind = [...new Set(h.remind.filter(Boolean))].sort();
    const i = st.habits.findIndex(x => x.id === h.id), old = st.habits[i];
    const plan = s => JSON.stringify([s.kind, s.kind === 'days' ? s.days.slice().sort() : 0, s.kind === 'week' ? s.times : 0, s.kind === 'every' ? s.every : 0]);
    if (old) { h.pauses = old.pauses; h.archived = old.archived; h.created = old.created; h.past = old.past || []; }
    const flip = old && L.isUnit(old) !== L.isUnit(h), sched = old && plan(old.sched) !== plan(h.sched), goal = old && !flip && L.isUnit(h) && old.target !== h.target;
    if ((sched || goal) && old.created < T()) {
      const to = T(), own = L.isUnit(old) ? { target: old.target } : {}; h.past = (old.past || []).filter(p => p.to <= to).map(p => Object.assign({}, own, p));
      if (!h.past.some(p => p.to === to)) h.past.push(Object.assign({ to, sched: JSON.parse(JSON.stringify(old.sched)) }, own));
    }
    if (sched) { delete h.sched.anchor; if (h.sched.kind === 'every' && old.created < T()) h.sched.anchor = T(); }
    if (flip) h.past = h.past.map(p => ({ to: p.to, sched: p.sched }));
    if (flip) for (const d in st.log) { const v = st.log[d][h.id]; if (v > 0) { if (L.isUnit(h)) st.log[d][h.id] = v >= 1 ? h.target : L.round2(h.target / 2); else if (v >= L.target(old, d)) st.log[d][h.id] = 1; else st.log[d][h.id] = L.TINY; } }
    if (i < 0) st.habits.push(h); else st.habits[i] = h;
    V.draft = null; V.stack.pop(); commit(); toast(i < 0 ? 'Habit added' : 'Changes saved'); if (N && h.remind.length && !info.notif) N.askNotif();
  },
  pause(e) { const h = H(e.h), t = T(); if (L.isPaused(h, t)) h.pauses.forEach(p => { if (!p.to) p.to = t; }); else h.pauses.push({ from: t, to: '' }); h.pauses = h.pauses.filter(p => p.from !== p.to); commit(); if (e.re) arrangeSheet(); else toast(L.isPaused(h, t) ? h.name + ' is paused' : h.name + ' is back on'); },
  archive(e) { const h = H(e.h); if (h.archived) { if (h.archived < T()) h.pauses.push({ from: h.archived, to: T() }); h.pauses = h.pauses.filter(p => p.from !== p.to); h.archived = ''; } else h.archived = T(); if (h.archived) V.stack.pop(); commit(); toast(h.archived ? 'Archived. Find it under More.' : 'Back on your list'); },
  del: e => confirmSheet('Delete ' + esc(H(e.h).name) + '?', 'Its full history goes too. Archive it instead if you might want it back.', 'Delete habit', 'doDel', `data-h="${e.h}"`),
  doDel(e) { keepUndo(); closeSheet(); st.habits = st.habits.filter(h => h.id !== e.h); st.settings.main = st.settings.main.filter(x => x !== e.h); st.goals.forEach(g => { g.habits = g.habits.filter(x => x !== e.h); }); st.focus.forEach(f => { if (f.h === e.h) f.h = ''; }); if (st.timer && st.timer.h === e.h) st.timer.h = ''; V.stack = []; commit(); toast('Habit deleted', true); },
  undo() {
    if (!undoJson) return; const rev = st.rev, before = L.clean(JSON.parse(undoJson));
    // Put back only what the action changed. Anything that arrived since (sync, other tab) stays.
    if (afterJson) { before.updated = Date.now() + 1; try { st = L.merge(L.clean(JSON.parse(afterJson)), before, st); } catch (e) { st = before; } } else st = before;
    st.rev = rev; undoJson = afterJson = null; $('#toast').style.display = 'none'; theme(); commit(); toast('Undone');
  },
  arrange: arrangeSheet, move(e) { const a = st.habits, i = a.findIndex(h => h.id === e.h); let j = i + +e.v; while (a[j] && a[j].archived) j += +e.v; if (!a[j]) return; [a[i], a[j]] = [a[j], a[i]]; commit(); arrangeSheet(); },
  todo(e) { const x = st.todos.find(t => t.id === e.v); x.done = x.done ? '' : T(); buzz(); commit(); },
  todoEdit(e) { const x = st.todos.find(t => t.id === e.v); sheet(`<h2>Task</h2><form data-f="todoSave" data-v="${x.id}"><label class="f"><span>What</span><input type="text" id="tText" maxlength="300" value="${esc(x.text)}"></label><label class="f"><span>Due</span><input type="date" id="tDue" value="${x.due}"></label><div class="btns"><button class="btn">Save task</button><button type="button" class="btn bad" data-a="todoDel" data-v="${x.id}">Delete task</button></div></form>`); },
  todoDel(e) { keepUndo(); closeSheet(); st.todos = st.todos.filter(t => t.id !== e.v); commit(); toast('Task deleted', true); },
  feel(e) { const y = st.days[e.d] = st.days[e.d] || {}; if (y[e.k] === +e.v) delete y[e.k]; else y[e.k] = +e.v; if (!Object.keys(y).length) delete st.days[e.d]; commit(); },
  coach(e) { if (e.x === 'edit') A.edit(e); else if (e.x === 'tiny') { L.setValue(st, H(e.h), T(), L.TINY); buzz(); commit(); toast('Counted. Your run is safe.'); } else if (e.x === 'arrange') arrangeSheet(); else if (e.x === 'review') reviewSheet(); else if (e.x === 'remindAt') { H(e.h).remind = [e.v]; commit(); toast('Reminder set for ' + e.v); if (N && !info.notif) N.askNotif(); } },
  review: reviewSheet, rSave() { const w = V.rw || L.weekStart(st, T()), r = { good: $('#rGood').value.trim(), hard: $('#rHard').value.trim(), next: $('#rNext').value.trim() }; if (r.good || r.hard || r.next) st.reviews[w] = r; else delete st.reviews[w]; if (r.next) { st.settings.change = r.next; st.settings.changeWeek = w; } else if (st.settings.changeWeek === w) st.settings.change = ''; closeSheet(); V.rDraft = null; commit(); toast('Review saved'); },
  snooze(e) { const sn = st.settings.snooze, w = L.add(T(), 7); sn[e.v] = w; if (e.h) sn['h:' + e.h] = w; for (const k in sn) if (sn[k] <= T()) delete sn[k]; commit(); toast('Hidden for a week'); const n = $('.wrap [data-a=snooze]') || $('.wrap h2'); if (n) { if (n.tagName === 'H2') n.tabIndex = -1; n.focus({ preventScroll: true }); } },
  restart() { st.settings.ydayHidden = T(); commit(); toast('Fresh start. Today counts.'); },
  away(e) { keepUndo(); const t = T(), ids = active().map(h => h.id), hit = d => st.log[d] && ids.some(k => st.log[d][k] !== undefined); let from = L.add(t, -1); while (from > L.add(t, -400) && !hit(L.add(from, -1)) && active().some(h => h.created < from)) from = L.add(from, -1);
    for (const h of active()) if (h.created < t && !L.isPaused(h, L.add(t, -1))) { h.pauses.push({ from: from < h.created ? h.created : from, to: t }); h.pauses = h.pauses.filter(p => !p.to || p.from < p.to); } st.settings.ydayHidden = t; commit(); toast('Marked as time off. Those days do not count.', true); },
  hideYday() { st.settings.ydayHidden = T(); commit(); },
  openOnly() { st.settings.openOnly = !st.settings.openOnly; commit(); },
  addTodoTom() { const v = $('#todoIn').value.trim(); if (!v) { toast('Type the task first'); return $('#todoIn').focus(); } st.todos.push({ id: L.uid(), text: v, due: L.add(T(), 1), done: '' }); commit(); $('#todoIn').value = ''; toast('Added for tomorrow'); },
  more() { V.more = true; render(); },
  shareWeb() { const name = fileName('json'), text = JSON.stringify(st); try { const f = new File([text], name, { type: 'application/json' }); if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f], title: 'Daily Grid backup' }).then(() => { st.settings.lastExport = T(); commit(); }, () => {}); } catch (e) {} A.export(); },
  snapsWeb() { Safe.list().then(a => sheet(`<h2>Go back to an earlier day</h2><p class="mute">This device keeps a spare copy of each of the last 14 days you used the app.</p><div class="menu" style="margin-top:8px">${a.length ? a.map(d => `<button data-a="snapWeb" data-v="${esc(d)}"><span style="flex:1">${D3[L.dow(d)]} ${short(d)}</span>${ic('right')}</button>`).join('') : '<p class="mute" style="padding:12px 0">The first copy is made today.</p>'}</div>`)); },
  snapWeb(e) { closeSheet(); Safe.get('day-' + e.v).then(s => s ? gotFile(s) : toast('That copy is gone.')); },
  goalEdit(e) { const g = st.goals.find(x => x.id === e.v); V.d2 = g ? JSON.parse(JSON.stringify(g)) : { id: L.uid(), name: '', why: '', due: '', steps: [{ id: L.uid(), text: '', done: false }], habits: [] }; goalSheet(); },
  gStep() { V.d2.steps.push({ id: L.uid(), text: '', done: false }); goalSheet(); const a = document.querySelectorAll('[data-g2^=s]'); a[a.length - 1].focus(); }, gStepX(e) { V.d2.steps.splice(+e.v, 1); goalSheet(); },
  gHabit(e, el) { const a = V.d2.habits, i = a.indexOf(e.h); i < 0 ? a.push(e.h) : a.splice(i, 1); el.setAttribute('aria-pressed', i < 0); },
  gSave() { const g = V.d2; g.name = g.name.trim(); if (!g.name) return toast('Give the goal a name'); g.steps = g.steps.filter(s => s.text.trim()); const i = st.goals.findIndex(x => x.id === g.id); i < 0 ? st.goals.push(g) : st.goals[i] = g; closeSheet(); commit(); toast('Goal saved'); },
  gDel() { keepUndo(); const id = V.d2.id; closeSheet(); st.goals = st.goals.filter(g => g.id !== id); commit(); toast('Goal deleted', true); },
  metricEdit(e) { const m = st.metrics.find(x => x.id === e.v) || { id: '', name: '', unit: '', target: null, log: {} }; sheet(`<h2>${m.id ? 'Edit number' : 'New number'}</h2>${m.id ? '' : `<div class="chips" style="margin-top:12px">${[['Weight', 'kg'], ['Money earned', 'Rs'], ['Followers', ''], ['Applications sent', ''], ['Calories', 'kcal'], ['Screen time', 'hours']].map(x => `<button class="chip" data-a="mIdea" data-n="${x[0]}" data-u="${x[1]}">${x[0]}</button>`).join('')}</div>`}<form data-f="metric" data-v="${m.id}"><label class="f"><span>Name</span><input type="text" id="mName" maxlength="60" value="${esc(m.name)}"></label><div class="two"><label class="f"><span>Unit</span><input type="text" id="mUnit" maxlength="20" value="${esc(m.unit)}"></label><label class="f"><span>Target</span><input type="number" inputmode="decimal" step="any" id="mTarget" value="${m.target == null ? '' : m.target}"></label></div><div class="btns"><button class="btn">Save</button>${m.id ? `<button type="button" class="btn bad" data-a="mDel" data-v="${m.id}">Delete</button>` : ''}</div></form>`); },
  mIdea(e) { $('#mName').value = e.n; $('#mUnit').value = e.u; }, mDel(e) { keepUndo(); closeSheet(); st.metrics = st.metrics.filter(m => m.id !== e.v); commit(); toast('Deleted', true); },
  metricLog(e) { const m = st.metrics.find(x => x.id === e.v), ds = Object.keys(m.log).sort().reverse().slice(0, 8); sheet(`<h2>${esc(m.name)}</h2><form data-f="mlog" data-v="${m.id}"><div class="two"><label class="f"><span>Value${m.unit ? ' in ' + esc(m.unit) : ''}</span><input type="number" inputmode="decimal" step="any" id="lVal"></label><label class="f"><span>Date</span><input type="date" id="lDate" max="${T()}" value="${T()}"></label></div><div class="btns"><button class="btn">Save entry</button></div></form>${ds.length ? `<div class="menu" style="margin-top:14px">${ds.map(d => `<button data-a="lDel" data-v="${m.id}" data-d="${d}"><span style="flex:1">${m.log[d]} ${esc(m.unit)}<small>${short(d)}</small></span><span class="mute small">Remove</span></button>`).join('')}</div>` : ''}`); $('#lVal').focus(); },
  lDel(e) { delete st.metrics.find(x => x.id === e.v).log[e.d]; commit(); A.metricLog(e); },
  focus(e) { if (top() && top().p === 'focus') return; go('focus', e.h || ''); }, startTimer(e) { const h = H(e.h), left = Math.max(1, Math.round(h.target - Math.max(0, L.value(st, h, T())))); st.timer = { h: h.id, mins: left, start: Date.now(), elapsed: 0 }; commit(); buzz(); },
  fh(e) { V.fh = e.v; render(); }, timerStart(e) { st.timer = { h: V.fh || '', mins: +e.v, start: Date.now(), elapsed: 0 }; commit(); buzz(); if (N && !info.notif) N.askNotif(); },
  timerPause() { const t = st.timer; if (t.start) { t.elapsed = elapsed(); t.start = 0; } else t.start = Date.now(); commit(); }, timerStop: () => endTimer(false), timerDrop() { keepUndo(); st.timer = null; commit(); toast('Timer discarded', true); },
  timerTick(e) { closeSheet(); L.setValue(st, H(e.h), e.d, 1, nowMin(e.d)); after(e); },
  theme(e) { st.settings.theme = e.v; theme(); commit(); }, ws(e) { const s = st.settings; if (s.reviewDay === (s.weekStart + 6) % 7) s.reviewDay = (+e.v + 6) % 7; s.weekStart = +e.v; commit(); }, set(e) { st.settings[e.k] = !st.settings[e.k]; commit(); }, hideSetup() { st.settings.setupHidden = true; commit(); },
  export() { if (DEMO) return out(); st.settings.lastExport = T(); save(); out(fileName('json'), 'application/json', JSON.stringify(st)); render(); }, share: () => N.shareFile(fileName('json'), 'application/json', JSON.stringify(st)), csv: () => out(fileName('csv'), 'text/csv', '\ufeff' + L.csv(st)),
  import() { if (N) return N.pickFile(); const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = () => { const r = new FileReader(); r.onload = () => gotFile(r.result); r.readAsText(i.files[0]); }; i.click(); },
  doRestore() { keepUndo(); const rev = st.rev; st = V.incoming; st.rev = Math.max(rev, st.rev); V.incoming = null; V.stack = []; closeSheet(); theme(); commit(); toast('Backup restored', true); },
  report() { const s = L.report(st, T()); if (N) { N.copy(s); toast('Report copied'); } else if (navigator.clipboard) navigator.clipboard.writeText(s).then(() => toast('Report copied'), () => out(fileName('txt'), 'text/plain', s)); else out(fileName('txt'), 'text/plain', s); },
  snaps() { const a = JSON.parse(N.snaps()); sheet(`<h2>Go back to an earlier day</h2><p class="mute">Each copy is how things stood at the end of that day.</p><div class="menu" style="margin-top:8px">${a.length ? a.map(d => `<button data-a="snap" data-v="${esc(d)}"><span style="flex:1">${D3[L.dow(d)]} ${short(d)}</span>${ic('right')}</button>`).join('') : '<p class="mute" style="padding:12px 0">The first copy appears tomorrow.</p>'}</div>`); }, snap(e) { closeSheet(); gotFile(N.snap(e.v)); },
  wipe: () => confirmSheet('Erase everything?', 'All habits, ticks, notes and goals are removed from this device.' + (S.cfg ? ' Sync is turned off here first, so GitHub and your other devices keep their data.' : '') + ' Save a backup first if you may want them.', 'Erase', 'doWipe'), doWipe() { if (S.cfg) S.off(); try { LS().removeItem(KEY + '-base'); LS().removeItem(KEY + '-shas'); } catch (e) {} keepUndo(); const s = st.settings, rev = st.rev; st = L.blank(); st.settings = s; st.rev = rev; V.stack = []; V.tab = 'today'; closeSheet(); commit(); toast('Everything erased', true); },
  linkBackup: () => N.linkBackup(), unlink() { N.unlinkBackup(); readInfo(); render(); toast('Automatic backup is off'); }, askNotif: () => N.askNotif(), testNotif: () => N.testNotif(), battery: () => N.openBattery(),
  install() { if (DEMO) sheet('<h2>Put it on your home screen</h2><p style="margin-top:8px">On the real page:<br>1. Open it in Chrome.<br>2. Tap the three dots at the top right.<br>3. Tap Add to Home screen, then Install.</p><p class="mute" style="margin-top:8px">You get an icon that opens full screen and works offline.</p>'); else if (installEv) { installEv.prompt(); installEv.userChoice.then(() => { installEv = null; render(); }); } else sheet(/iPhone|iPad/.test(navigator.userAgent) ? '<h2>Put it on your home screen</h2><p style="margin-top:8px">In Safari, tap Share, then Add to Home Screen.</p>' : '<h2>Put it on your home screen</h2><p style="margin-top:8px">1. Open this page in Chrome.<br>2. Tap the three dots at the top right.<br>3. Tap Add to Home screen, then Install.</p><p class="mute" style="margin-top:8px">If Install is not offered, pick Create shortcut. It works the same.</p>'); },
  calSheet() { const list = active().filter(h => h.remind.length), none = active().filter(h => !h.remind.length), s = st.settings; sheet(`<h2>Reminders in Google Calendar</h2><p class="mute">Tap one. Calendar opens with it filled in and repeating. Set its notification to 0 minutes before, then save.</p><div class="menu" style="margin-top:8px">${list.map(h => h.remind.map(m => calRow(h.name, `${planText(h)} at ${m}`, calLink(h.name, m, rrule(h), nextDue(h), [h.cue, h.tiny && 'Bad day? ' + h.tiny].filter(Boolean).join('. ')))).join('')).join('')}${calRow('Evening check', `Every day at ${s.nudge}`, calLink('Tick today in Daily Grid', s.nudge, 'FREQ=DAILY', T(), ''))}${calRow('Weekly review', `${DAYS[s.reviewDay]} at ${s.reviewTime}`, calLink('Weekly review in Daily Grid', s.reviewTime, 'FREQ=WEEKLY;BYDAY=' + BY[s.reviewDay], L.add(T(), (s.reviewDay - L.dow(T()) + 7) % 7), ''))}</div>${none.length ? `<p class="mute small" style="margin-top:10px">No time set yet: ${none.map(h => esc(h.name)).join(', ')}. Edit a habit to add one.</p>` : ''}`); },
  syncSheet() { const on = S.cfg; sheet(on ? `<h2>Sync is on</h2><p class="mute">${esc(on.repo)}. ${S.err ? esc(S.err) : S.at ? 'Last synced ' + ago(S.at) + '.' : ''}</p><p style="margin-top:10px">New phone or laptop? Open this same page there and connect with the same repo and a token.</p><div class="btns"><button class="btn" data-a="syncNow">Sync now</button><button class="btn alt" data-a="syncEdit">Change token</button><button class="btn bad" data-a="syncOff">Turn off sync</button></div>` : syncForm('')); },
  syncEdit() { sheet(syncForm(S.cfg.repo)); }, syncOff() { S.off(); closeSheet(); render(); toast('Sync is off. Your data is still here.'); }, syncNow() { closeSheet(); S.run().then(() => toast(S.err || 'Synced')); },
  widgets() { sheet(`<h2>Home screen widgets</h2><p class="mute">${info.canPin ? 'Pick one and your phone asks to place it.' : 'Hold an empty spot on your home screen, tap Widgets, and find Daily Grid.'}</p><div class="menu" style="margin-top:8px">${[['week', 'Week grid', 'All habits, 7 days. Tap a circle to tick it.'], ['today', 'Today list', 'What is due today, one tap each.'], ['ring', 'Progress', 'Small one. How much of today is done.']].map(x => info.canPin ? `<button data-a="pin" data-v="${x[0]}"><span style="flex:1">${x[1]}<small>${x[2]}</small></span>${ic('plus')}</button>` : `<p style="padding:10px 0"><b>${x[1]}</b><br><span class="mute">${x[2]}</span></p>`).join('')}</div>`); }, pin(e) { closeSheet(); N.pinWidget(e.v); }
};
function after(e) {
  buzz(); const i = L.dayInfo(st, e.d); commit();
  document.querySelectorAll(`[data-h="${e.h}"][data-d="${e.d}"]`).forEach(x => { if (x.matches('.tick,.cell')) x.classList.add('pop'); });
  if (e.d === T() && i.total > 1 && i.done === i.total && L.isDone(st, H(e.h), e.d)) toast('That is everything for today. Well done.');
}
const F = {
  async sync(e) {
    if (DEMO) return toast('Sync works in the real app, not in this demo.');
    const repo = $('#sRepo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/?$/, ''), token = $('#sTok').value.trim(), b = $('.sheet [data-f=sync] .btn');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return toast('Write the repo as name/repo'); if (!token) return toast('Paste the token');
    b.disabled = true; b.textContent = 'Connecting'; const err = await S.connect(repo, token);
    if (err) { toast(err); if (b.isConnected) { b.disabled = false; b.textContent = 'Connect'; } return; }
    closeSheet(); render(); toast('Sync is on');
  },
  addTodo() { const v = $('#todoIn').value.trim(); if (!v) return; st.todos.push({ id: L.uid(), text: v, due: '', done: '' }); commit(); $('#todoIn').value = ''; $('#todoIn').focus(); },
  todoSave(e) { const x = st.todos.find(t => t.id === e.v), v = $('#tText').value.trim(); if (v) x.text = v; x.due = $('#tDue').value; closeSheet(); commit(); },
  setNum(e) { const v = Math.max(0, parseFloat($('#numIn').value) || 0); closeSheet(); L.setValue(st, H(e.h), e.d, v, nowMin(e.d)); after(e); },
  note(e) { const v = $('#noteIn').value.trim(); if (v) (st.notes[e.d] = st.notes[e.d] || {})[e.h] = v; else if (st.notes[e.d]) { delete st.notes[e.d][e.h]; if (!Object.keys(st.notes[e.d]).length) delete st.notes[e.d]; } closeSheet(); commit(); toast('Note saved'); },
  metric(e) { const n = $('#mName').value.trim(); if (!n) return toast('Give it a name'); const t = parseFloat($('#mTarget').value), o = { name: n, unit: $('#mUnit').value.trim(), target: isNaN(t) ? null : t }; const m = st.metrics.find(x => x.id === e.v); if (m) Object.assign(m, o); else st.metrics.push(Object.assign({ id: L.uid(), log: {} }, o)); closeSheet(); commit(); },
  mlog(e) { const v = parseFloat($('#lVal').value), d = $('#lDate').value; if (isNaN(v) || !d) return toast('Enter a value and a date'); st.metrics.find(x => x.id === e.v).log[d] = v; closeSheet(); commit(); toast('Saved'); }
};

// ---------- events ----------
let hold = null, skipClick = false;
const newDay = () => { if (shownDay === T()) return false; shownDay = T(); V.day = null; return true; };
document.addEventListener('click', ev => {
  if (skipClick) { skipClick = false; ev.preventDefault(); ev.stopPropagation(); return; }
  if (ev.target.id === 'shade') return closeSheet();
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  sync();
  // The screen still shows yesterday as today: show the new day first, so a tap never lands on the wrong day.
  if (!N && el.dataset.d && el.dataset.d === shownDay && shownDay !== T() && V.tab === 'today' && !top() && !V.day) { newDay(); closeSheet(); render(); return toast('A new day has started. This is today.'); }
  A[el.dataset.a](el.dataset, el);
}, true);
document.addEventListener('submit', ev => { ev.preventDefault(); sync(); const f = ev.target; F[f.dataset.f](f.dataset); });
document.addEventListener('pointerdown', ev => {
  skipClick = false; const el = ev.target.closest('[data-long]'); clearTimeout(hold && hold.t); hold = null;
  if (el) hold = { x: ev.clientX, y: ev.clientY, t: setTimeout(() => { hold = null; skipClick = true; sync(); buzz(); A[el.dataset.long](el.dataset, el); setTimeout(() => { skipClick = false; }, 1200); }, 450) };
});
document.addEventListener('pointermove', ev => { if (hold && Math.hypot(ev.clientX - hold.x, ev.clientY - hold.y) > 10) { clearTimeout(hold.t); hold = null; } });
for (const n of ['pointerup', 'pointercancel', 'scroll']) document.addEventListener(n, () => { if (hold) { clearTimeout(hold.t); hold = null; } }, true);
document.addEventListener('contextmenu', ev => { if (!ev.target.closest('input,textarea')) ev.preventDefault(); });
document.addEventListener('input', ev => {
  const e = ev.target, b = e.dataset.b, g = e.dataset.g2;
  if (b) { const h = V.draft; if (b === 'target' || b === 'step') h[b] = parseFloat(e.value) || 0; else if (b === 'every') h.sched.every = Math.max(1, parseInt(e.value) || 0); else if (b.startsWith('remind.')) h.remind[+b.slice(7)] = e.value; else h[b] = e.value; if (b === 'name' && $('#tinyIdea')) $('#tinyIdea').innerHTML = tinyChip(h); }
  if (g) { if (g[0] === 's' && g.length > 1 && !isNaN(g.slice(1))) V.d2.steps[+g.slice(1)].text = e.value; else V.d2[g] = e.value; }
});
document.addEventListener('change', ev => {
  const e = ev.target, c = e.dataset.c; if (!c) return; sync();
  if (c === 'sleep' || c === 'note') { const y = st.days[e.dataset.d] = st.days[e.dataset.d] || {}; const v = c === 'sleep' ? Math.min(24, Math.max(0, parseFloat(e.value) || 0)) : e.value.trim(); if (v) y[c] = v; else delete y[c]; if (!Object.keys(y).length) delete st.days[e.dataset.d]; save(); }
  else if (c === 'step') { const s = st.goals.find(g => g.id === e.dataset.g).steps.find(s => s.id === e.dataset.s); s.done = e.checked; buzz(); commit(); }
  else if (c === 'set') { const k = e.dataset.k; if (!e.value) return render(); st.settings[k] = typeof st.settings[k] === 'number' ? +e.value : e.value; commit(); }
});
document.addEventListener('pointerover', tip); document.addEventListener('pointerdown', tip);
let tipT;
function tip(ev) { const el = ev.target.closest && ev.target.closest('[data-tip]'), t = $('#tip'), s = el && el.getAttribute('data-tip'); if (!s) { t.style.display = 'none'; return; } t.textContent = s; t.style.display = 'block'; const w = t.offsetWidth; t.style.left = Math.max(8, Math.min(innerWidth - w - 8, ev.clientX - w / 2)) + 'px'; t.style.top = Math.max(8, ev.clientY - 52) + 'px'; clearTimeout(tipT); tipT = setTimeout(() => { t.style.display = 'none'; }, 2500); }
document.addEventListener('keydown', ev => { if (ev.key !== 'Escape') return; if (ev.target.matches && ev.target.matches('input,textarea,select')) { ev.target.blur(); return; } window.goBack(); });
let rw; window.addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; if (!sheetOpen && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) render(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
if (!N) window.addEventListener('storage', e => {
  if (e.key === KEY && e.newValue) { load(); quietRender(); }
  if (e.key === KEY + '-sync') { clearTimeout(S.t); S.cfg = null; S.init(); quietRender(); } // sync turned off or changed in another tab
});

// Called by the Android side
window.goBack = () => { if (sheetOpen) { closeSheet(); return true; } if (V.stack.length) { if (top().p === 'edit') { if (V.draft && !H(V.draft.id) && V.draft.name.trim()) { V.keep = V.draft; toast('Kept your new habit. Tap + to go on.'); } V.draft = null; } back(); return true; } if (V.tab !== 'today') { A.tab({ v: 'today' }); return true; } return false; };
window.addEventListener('popstate', () => { if (!guarded) return; guarded = false; if (window.goBack()) guard(); else history.back(); });
function route(r) { if (!r) return; closeSheet(); V.stack = []; if (r === 'today') { V.tab = 'today'; V.day = null; render(); } else if (r === 'grid') { V.tab = 'grid'; render(); } else if (r === 'focus') go('focus', ''); else if (r === 'review') { V.tab = 'grow'; render(); reviewSheet(); } else if (r === 'todo') { V.tab = 'today'; render(); const i = $('#todoIn'); i.scrollIntoView({ block: 'center' }); i.focus(); } }
let shownDay = '';
window.fromNative = (type, data) => {
  if (type === 'resume') {
    readInfo(); theme();
    try { const r = JSON.parse(readRaw()); if (r && r.rev !== st.rev) { st = L.clean(r); memo = {}; if (sheetOpen && !V.d2) closeSheet(); } } catch (e) {}
    if (!V.draft && !sheetOpen && !(document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && shownDay === T())) render(); shownDay = T(); route(data);
  } else if (type === 'file') gotFile(data); else if (type === 'toast') { readInfo(); render(); toast(data); } else if (type === 'info') { readInfo(); theme(); if (!sheetOpen && !V.draft) render(); }
};
S.init(); load(); readInfo(); theme(); shownDay = T(); rw = innerWidth; render(); Safe.check();
if (N) route(N.route());
if (WEB && !DEMO) {
  const g = new URLSearchParams(location.search).get('go'); if (g) { history.replaceState(null, '', location.pathname); route(g); }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; }); window.addEventListener('appinstalled', () => { installEv = null; quietRender(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  document.addEventListener('visibilitychange', () => { if (S.cfg) S.run(); }); window.addEventListener('online', () => S.run()); setInterval(() => { if (!document.hidden) S.run(); }, 300000); S.run();
}
if (!N) {
  const fresh = () => { if (shownDay !== T() && !V.draft && !sheetOpen && !typing()) { newDay(); render(); } };
  setInterval(fresh, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) fresh(); }); window.addEventListener('focus', fresh); window.addEventListener('pageshow', fresh);
}
window.__dg = { V, toast, home() { V.stack = []; V.tab = 'today'; V.day = null; V.gridAt = null; V.draft = null; closeSheet(); }, get st() { return st; }, set st(x) { st = x; commit(); }, render };
})();
