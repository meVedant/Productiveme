// Pure logic. No screen code here, so it can be tested in Node.
(function (root) {
  'use strict';
  const DAY = 864e5;
  const pad = n => String(n).padStart(2, '0');
  // The same few thousand dates are asked for again and again, so remember them. Keeps a tick quick after years of use.
  const once = f => { const m = new Map(); return x => { let y = m.get(x); if (y === undefined) { y = f(x); if (m.size > 20000) m.clear(); m.set(x, y); } return y; }; };
  const dn = once(s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY));
  const ds = once(n => new Date(n * DAY).toISOString().slice(0, 10));
  const add = (s, n) => ds(dn(s) + n);
  const diff = (a, b) => dn(b) - dn(a);
  const dow = s => (dn(s) + 4) % 7; // 0 = Sunday
  const round2 = n => Math.round(n * 100) / 100;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  const REST = -1, TINY = 0.5;
  // About 66 daily reps bring strength close to 95 percent.
  const BASE = Math.pow(0.05, 1 / 66);

  function todayStr(st, now) {
    const d = new Date((now || Date.now()) - ((st && st.settings.dayEnd) || 0) * 36e5);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  const weekStart = (st, d) => add(d, -((dow(d) - st.settings.weekStart + 7) % 7));

  const isUnit = h => h.type === 'count' || h.type === 'time';
  // A changed target counts from that day. Older days keep the target they had.
  const target = (h, d) => { if (!isUnit(h)) return 1; const p = d && (h.past || []).find(x => d < x.to); return Math.max(0.01, p && p.target || h.target); };
  const value = (st, h, d) => { const r = st.log[d]; return r && r[h.id] !== undefined ? r[h.id] : 0; };
  const isDone = (st, h, d) => value(st, h, d) >= target(h, d);
  const isWeekly = h => h.sched.kind === 'week';
  // Dated plans: h.past holds older schedules, each used for days before its 'to' date.
  const schedAt = (h, d) => { if (d && h.past && h.past.length) for (const p of h.past) if (d < p.to) return p.sched; return h.sched; };
  const weeklyAt = (h, d) => schedAt(h, d).kind === 'week';
  const live = (h, d) => d >= h.created && !(h.archived && d >= h.archived) && !isPaused(h, d);

  function isPaused(h, d) {
    return h.pauses.some(p => d >= p.from && (!p.to || d < p.to));
  }
  function isDue(h, d) {
    if (d < h.created || (h.archived && d >= h.archived) || isPaused(h, d)) return false;
    const s = schedAt(h, d);
    if (s.kind === 'days') return s.days.includes(dow(d));
    if (s.kind === 'every') { const k = Math.max(1, s.every); return ((diff(s.anchor || h.created, d) % k) + k) % k === 0; }
    return true;
  }
  // What one cell in the grid shows
  function cell(st, h, d, today) {
    const v = value(st, h, d);
    if (v === REST) return 'rest';
    if (v >= target(h, d)) return 'done';
    if (!isUnit(h) && v === TINY) return 'tiny';
    if (v > 0) return 'part';
    if (d > today) return 'future';
    if (!isDue(h, d)) return 'off';
    if (weeklyAt(h, d)) return weekCount(st, h, d) >= schedAt(h, d).times ? 'off' : 'open';
    return d === today ? 'open' : 'miss';
  }
  function frac(st, h, d) {
    const v = value(st, h, d);
    return v <= 0 ? 0 : clamp(v / target(h, d), 0, 1);
  }
  function weekCount(st, h, d) {
    const a = weekStart(st, d); let n = 0;
    for (let i = 0; i < 7; i++) if (isDone(st, h, add(a, i))) n++;
    return n;
  }

  // Habits that count for the day. Flexible (x per week) habits count only when done.
  function dayInfo(st, d) {
    let done = 0, total = 0, sum = 0; const list = [];
    for (const h of st.habits) {
      const ok = isDone(st, h, d);
      if (weeklyAt(h, d)) { if (ok) { done++; total++; sum++; list.push(h); } continue; }
      if (!isDue(h, d) && !ok) continue;
      if (value(st, h, d) === REST) continue;
      total++; list.push(h); sum += frac(st, h, d); if (ok) done++;
    }
    return { done, total, frac: total ? sum / total : 0, list };
  }

  function streak(st, h, today) {
    let cur = 0, best = 0;
    if (isWeekly(h)) {
      let w = weekStart(st, h.created); const tw = weekStart(st, today);
      for (; w <= tw; w = add(w, 7)) {
        let off = true; for (let i = 0; i < 7; i++) if (!isPaused(h, add(w, i))) { off = false; break; }
        const e = add(w, 6); if (!weeklyAt(h, e)) continue; // a week on an older daily plan does not count either way
        if (weekCount(st, h, w) >= schedAt(h, e).times) { cur++; best = Math.max(best, cur); }
        else if (off) continue;
        else if (w !== tw && w !== weekStart(st, h.created)) cur = 0;
      }
      return { cur, best, unit: 'week' };
    }
    for (let n = dn(h.created), e = dn(today); n <= e; n++) {
      const d = ds(n), v = value(st, h, d);
      if (v >= target(h, d)) { cur++; best = Math.max(best, cur); continue; }
      if (v === REST || (!isUnit(h) && v === TINY) || !isDue(h, d) || weeklyAt(h, d) || d === today) continue;
      cur = 0;
    }
    return { cur, best, unit: 'day' };
  }

  // from: start later to save time. Days older than about 400 change the result by less than 0.0001.
  function strengthSeries(st, h, today, from) {
    const out = []; let s = 0;
    const k = h.sched;
    const f = k.kind === 'days' ? Math.max(1, k.days.length) / 7 : k.kind === 'every' ? 1 / Math.max(1, k.every) : k.kind === 'week' ? k.times / 7 : 1;
    const m = Math.pow(BASE, 1 / Math.sqrt(f));
    const hit = x => { s = s * m + x * (1 - m); };
    for (let n = Math.max(dn(h.created), from ? dn(from) : -1e9), e = dn(today); n <= e; n++) {
      const d = ds(n), v = value(st, h, d);
      if (weeklyAt(h, d)) {
        if (isDone(st, h, d)) hit(1);
        const last = add(weekStart(st, d), 6);
        if (d === last && d < today && !isPaused(h, d) && weekStart(st, d) >= h.created)
          for (let i = weekCount(st, h, d); i < schedAt(h, d).times; i++) hit(0);
      } else if (v >= target(h, d)) hit(1);
      else if (v !== REST && isDue(h, d)) { const x = frac(st, h, d); if (x > 0) hit(x); else if (d !== today) hit(0); }
      out.push({ d, v: s });
    }
    return out;
  }
  const strength = (st, h, today) => { const a = strengthSeries(st, h, today, add(today, -400)); return a.length ? a[a.length - 1].v : 0; };

  // Share of planned reps done between two dates. Today counts only once something is logged.
  function rate(st, h, from, to, today) {
    if (from < h.created) from = h.created;
    if (to > today) to = today;
    // Dated plans: work out each stretch with the plan it had, then add them up.
    const cuts = (h.past || []).map(p => p.to).filter(x => x > from && x <= to);
    if (!cuts.length) return rate1(st, h, from, to, today, schedAt(h, from));
    let done = 0, due = 0, a = from;
    for (const c of [...cuts, add(to, 1)]) { const r = rate1(st, h, a, add(c, -1), today, schedAt(h, a)); done += r.done; due += r.due; a = c; }
    return { done, due, pct: due ? Math.min(1, done / due) : null };
  }
  function rate1(st, h, from, to, today, k) {
    let done = 0, due = 0;
    if (k.kind === 'week') {
      const t = k.times, tw = weekStart(st, today);
      for (let w = weekStart(st, from); w <= to; w = add(w, 7)) {
        let c = 0, avail = 0, inWin = 0, open = 0;
        for (let i = 0; i < 7; i++) {
          const d = add(w, i); if (!live(h, d)) continue;
          avail++; const ok = isDone(st, h, d); if (ok) c++;
          if (d >= from && d <= to) inWin++;
          if (w === tw && d >= today && !(d === today && ok)) open++;
        }
        if (!avail) continue;
        const T = t * avail / 7, share = inWin / avail;
        if (w === tw) { due += Math.min(T, c) + Math.max(0, T - c - open); done += Math.min(c, T); }
        else { due += T * share; done += Math.min(c, T) * share; }
      }
      return { done, due, pct: due ? Math.min(1, done / due) : null };
    }
    for (let n = dn(from), e = dn(to); n <= e; n++) {
      const d = ds(n), v = value(st, h, d);
      if (v === REST) continue;
      const x = frac(st, h, d);
      if (!isDue(h, d) || weeklyAt(h, d)) { if (x >= 1) { done++; due++; } continue; }
      if (d === today && x === 0) continue;
      due++; done += x;
    }
    return { done, due, pct: due ? done / due : null };
  }
  function overall(st, from, to, today) {
    if (to >= today && !st.habits.some(h => h.created < today)) { const i = dayInfo(st, today); return { done: i.frac * i.total, due: i.total, pct: i.total ? i.frac : null }; }
    let done = 0, due = 0;
    for (const h of st.habits) { const r = rate(st, h, from, to, today); done += r.done; due += r.due; }
    return { done, due, pct: due ? done / due : null };
  }

  const restsUsed = (st, h, d) => {
    const m = d.slice(0, 7); let n = 0;
    for (const k in st.log) if (k.startsWith(m) && st.log[k][h.id] === REST) n++;
    return n;
  };

  // ---- changes ----
  function setValue(st, h, d, v, minuteOfDay) {
    const was = isDone(st, h, d);
    if (!st.log[d]) st.log[d] = {};
    if (!v) {
      delete st.log[d][h.id]; if (!Object.keys(st.log[d]).length) delete st.log[d];
      if (st.at[d]) { delete st.at[d][h.id]; if (!Object.keys(st.at[d]).length) delete st.at[d]; }
      return;
    }
    st.log[d][h.id] = v === REST ? REST : round2(v);
    if (v !== REST && d < h.created) {
      for (const s of [h.sched, ...(h.past || []).map(p => p.sched)]) if (!s.anchor) s.anchor = h.created;
      if (diff(d, h.created) > 1) h.pauses.push({ from: add(d, 1), to: h.created });
      h.created = d;
    }
    if (!was && isDone(st, h, d) && minuteOfDay !== undefined) (st.at[d] = st.at[d] || {})[h.id] = minuteOfDay;
  }
  // One tap on a habit. Units go up by one step, everything else flips.
  function tap(st, h, d, minuteOfDay) {
    const v = value(st, h, d);
    if (v >= target(h, d)) return setValue(st, h, d, 0);
    if (!isUnit(h)) return setValue(st, h, d, 1, minuteOfDay);
    setValue(st, h, d, Math.max(0, v) + (h.step > 0 ? h.step : 1), minuteOfDay);
  }
  function toggleFull(st, h, d, minuteOfDay) {
    setValue(st, h, d, isDone(st, h, d) ? 0 : target(h, d), minuteOfDay);
  }

  // ---- points, level, badges ----
  function points(st, today) {
    let xp = 0, ticks = 0, perfect = 0, run = 0, bestRun = 0, comeback = false;
    let gap = 0;
    const keys = Object.keys(st.log).sort();
    if (keys.length) for (let n = dn(keys[0]), e = dn(today); n <= e; n++) {
      const i = dayInfo(st, ds(n));
      ticks += i.done; xp += i.done * 10;
      if (i.done && gap >= 3) comeback = true;
      gap = i.done ? 0 : gap + 1;
      if (i.total && i.done === i.total) { perfect++; run++; xp += 20; bestRun = Math.max(bestRun, run); } else if (i.total && ds(n) !== today) run = 0;
    }
    const checkins = Object.keys(st.days).length;
    xp += checkins * 5 + Object.keys(st.reviews).length * 30;
    const level = Math.floor(Math.sqrt(xp / 50)) + 1;
    const lo = 50 * (level - 1) ** 2, hi = 50 * level ** 2;
    let best = 0, strong = 0;
    for (const h of st.habits) {
      const s = streak(st, h, today); if (s.unit === 'day') best = Math.max(best, s.best);
      if (strength(st, h, today) >= 0.8) strong++;
    }
    const goals = st.goals.filter(g => g.steps.length && g.steps.every(s => s.done)).length;
    const B = (name, how, have, need) => ({ name, how, have: Math.min(have, need), need, got: have >= need });
    const badges = [
      B('First tick', 'Finish one habit', ticks, 1),
      B('Full day', 'Finish every habit in a day', perfect, 1),
      B('One week', '7 days in a row on one habit', best, 7),
      B('Three weeks', '21 days in a row on one habit', best, 21),
      B('Two months', '66 days in a row on one habit', best, 66),
      B('Full week', '7 full days in a row', bestRun, 7),
      B('Hundred', '100 ticks in total', ticks, 100),
      B('Thousand', '1000 ticks in total', ticks, 1000),
      B('Back again', 'Return after 3 or more empty days', comeback ? 1 : 0, 1),
      B('Looking back', 'Write 4 weekly reviews', Object.keys(st.reviews).length, 4),
      B('Solid', 'Get one habit to 80 strength', strong, 1),
      B('Goal met', 'Finish every step of a goal', goals, 1)
    ];
    return { xp, level, lo, hi, ticks, perfect, badges };
  }

  // ---- coach: plain rules over your own data, nothing leaves the phone ----
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const pc = x => Math.round(x * 100) + '%';
  function missRun(st, h, today) {
    if (isWeekly(h)) return 0;
    let n = 0;
    for (let d = add(today, -1); d >= h.created; d = add(d, -1)) {
      const c = cell(st, h, d, today);
      if (c === 'off' || c === 'rest') continue;
      if (c === 'miss') n++; else break;
    }
    return n;
  }
  function usualMinute(st, h) {
    const cut = (st.settings.dayEnd || 0) * 60;
    const a = Object.keys(st.at).sort().slice(-45).map(d => st.at[d][h.id]).filter(x => x !== undefined).map(x => x < cut ? x + 1440 : x).sort((x, y) => x - y);
    if (a.length < 5) return null;
    const mid = a[a.length >> 1];
    const near = a.filter(x => Math.abs(x - mid) <= 75).length / a.length;
    return near >= 0.6 ? mid % 1440 : null;
  }
  const hhmm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  // Days in a row, ending yesterday, with nothing ticked at all. Used for the comeback card.
  function emptyRun(st, today) {
    const act = st.habits.filter(h => !h.archived); if (!act.length) return 0;
    const first = act.reduce((m, h) => h.created < m ? h.created : m, today); let n = 0;
    for (let d = add(today, -1); d >= first && n < 400; d = add(d, -1)) {
      const r = st.log[d]; if (r && act.some(h => r[h.id] !== undefined)) break;
      if (act.some(h => isDue(h, d) || weeklyAt(h, d) && live(h, d))) n++;
    }
    return n;
  }
  // Last week in short: done share, change on the week before, best and weakest habit.
  function weekSummary(st, w, today) {
    const end = add(w, 6) < today ? add(w, 6) : today, o = overall(st, w, end, today), p = overall(st, add(w, -7), add(w, -1), today);
    const hs = st.habits.filter(h => !h.archived).map(h => ({ h, r: rate(st, h, w, end, today) })).filter(x => x.r.pct !== null && x.r.due >= 1).sort((x, y) => y.r.pct - x.r.pct);
    return { pct: o.pct, prev: p.due >= 5 ? p.pct : null, best: hs.length > 1 ? hs[0] : null, worst: hs.length > 1 && hs[hs.length - 1].r.pct < hs[0].r.pct ? hs[hs.length - 1] : null };
  }

  // How many standard errors apart two shares are. Small gaps and small samples score low.
  const gapZ = (k1, n1, k0, n0) => { const p = (k1 + k0) / (n1 + n0); return (k1 / n1 - k0 / n0) / Math.sqrt(Math.max(1e-9, p * (1 - p) * (1 / n1 + 1 / n0))); };
  const meanVar = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return [m, a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)]; };
  function insights(st, today) {
    const out = [];
    const act = st.habits.filter(h => !h.archived && !isPaused(h, today));
    const push = (p, kind, text, why, action) => out.push({ p, kind, text, why, action });
    const days = act.length ? Math.max(...act.map(h => diff(h.created, today))) + 1 : 0;

    for (const h of act) {
      const age = diff(h.created, today) + 1, mr = missRun(st, h, today), doneToday = isDone(st, h, today);
      const small = !isUnit(h) && !isWeekly(h), kept = (h.past || []).length ? diff(h.past[h.past.length - 1].to, today) : age;
      if (mr >= 2 && !doneToday && value(st, h, today) !== TINY && value(st, h, today) !== REST)
        push(100 + mr, 'fix', `${h.name}: ${mr} misses in a row.`, !small ? 'Log any amount today to get moving again. If the target feels too big, lower it.' : h.tiny ? `Do the small version today: ${h.tiny}.` : 'Pick a version so small you cannot say no, and do that today.', !small ? { a: 'edit', label: 'Change the plan', h: h.id } : h.tiny ? { a: 'tiny', label: 'Did the small version', h: h.id } : { a: 'edit', label: 'Set a small version', h: h.id });

      const r14 = rate(st, h, add(today, -13), today, today);
      const r21 = rate(st, h, add(today, -20), today, today);
      if (age >= 7 && r14.pct !== null && r14.pct < 0.6 && !h.cue && h.type !== 'quit')
        push(80, 'fix', `${h.name} has no set time or place.`, `You did it ${pc(r14.pct)} of the time lately. Tie it to something you already do every day.`, { a: 'edit', label: 'Add when and where', h: h.id });
      if (isUnit(h) && kept >= 14 && r14.due >= 7 && r14.pct !== null && r14.pct < 0.4)
        push(75, 'fix', `${h.name}: the target may be too high.`, `You reach ${pc(r14.pct)} of it. Try ${round2(Math.max(h.step || 1, h.target / 2))} ${h.unit} for two weeks.`, { a: 'edit', label: 'Change target', h: h.id });
      if (isUnit(h) && kept >= 21 && r21.due >= 10 && r21.pct !== null && r21.pct >= 0.92)
        push(40, 'up', `${h.name} is getting easy.`, `You hit ${pc(r21.pct)} over 3 weeks. You could go from ${h.target} to ${round2(h.target * 1.2)} ${h.unit}.`, { a: 'edit', label: 'Raise target', h: h.id });

      // weak weekday
      if (age >= 42 && !isWeekly(h)) {
        const c = Array.from({ length: 7 }, () => [0, 0]);
        for (let i = 1; i <= Math.min(age, 98); i++) { const d = add(today, -i); if (d < h.created) break; if (!isDue(h, d) || value(st, h, d) === REST) continue; const w = dow(d); c[w][1]++; c[w][0] += frac(st, h, d); }
        const all = c.reduce((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0]);
        let w = -1, low = 1;
        c.forEach((x, i) => { if (x[1] >= 6 && x[0] / x[1] < low) { low = x[0] / x[1]; w = i; } });
        const k = w < 0 ? 0 : all[0] - c[w][0], n = w < 0 ? 0 : all[1] - c[w][1], rest = n ? k / n : 0;
        if (w >= 0 && n >= 12 && rest - low >= 0.3 && gapZ(k, n, c[w][0], c[w][1]) >= 3.4) push(60, 'fix', `${WD[w]} is the weak day for ${h.name}.`, `${pc(low)} on ${WD[w]}s, ${pc(rest)} on other days. Move the time, or take ${WD[w]} off the plan.`, { a: 'edit', label: 'Change days', h: h.id });
      }
      const um = usualMinute(st, h);
      if (um !== null && !h.remind.length) push(45, 'up', `You usually do ${h.name} around ${hhmm(um)}.`, 'A reminder 15 minutes before can protect that slot.', { a: 'remindAt', label: 'Remind me at ' + hhmm(Math.max(0, um - 15)), h: h.id, v: hhmm(Math.max(0, um - 15)) });
      const s = streak(st, h, today);
      if (s.best >= 5 && s.cur === s.best - 1 && !doneToday) push(55, 'up', `${h.name}: one more ties your best run.`, `Your best is ${s.best} ${s.unit}s.`, null);
    }
    // too much at once
    const o14 = overall(st, add(today, -13), today, today);
    if (act.length >= 6 && days >= 14 && o14.due >= 30 && o14.pct !== null && o14.pct < 0.5)
      push(90, 'fix', `You track ${act.length} habits and finish ${pc(o14.pct)}.`, 'Pause two or three. Bring them back when the rest feel automatic.', { a: 'arrange', label: 'Choose what to pause' });
    // this week against last
    const a = overall(st, add(today, -6), today, today), b = overall(st, add(today, -13), add(today, -7), today);
    if (a.pct !== null && b.pct !== null && a.due >= 10 && b.due >= 10 && days >= 14) {
      const g = Math.round((a.pct - b.pct) * 100);
      if (Math.abs(g) >= 10) push(50, g > 0 ? 'up' : 'fix', g > 0 ? `Better than last week.` : `A bit lower than last week.`, `${pc(b.pct)} of your plan done in the 7 days before, ${pc(a.pct)} in the last 7.`, g > 0 ? null : { a: 'review', label: 'Write a weekly review' });
    }
    // pairs, and mood
    const span = []; for (let i = 1; i < 90; i++) { const d = add(today, -i); if (st.log[d]) span.push(d); }
    let pair = null;
    for (const x of act) for (const y of act) {
      if (x === y || isWeekly(x) || isWeekly(y)) continue; let n1 = 0, k1 = 0, n0 = 0, k0 = 0;
      for (const d of span) { if (!isDue(x, d) || !isDue(y, d) || value(st, x, d) === REST || value(st, y, d) === REST) continue; const q = isDone(st, y, d) ? 1 : 0; if (isDone(st, x, d)) { n1++; k1 += q; } else { n0++; k0 += q; } }
      if (n1 < 14 || n0 < 14) continue; const g = k1 / n1 - k0 / n0;
      if (g >= 0.35 && gapZ(k1, n1, k0, n0) >= 3.8 && (!pair || g > pair.g)) pair = { x, y, g, p1: k1 / n1, p0: k0 / n0 };
    }
    if (pair) push(35, 'link', `${pair.x.name} and ${pair.y.name} go together.`, `On days with the first, you did the second ${pc(pair.p1)} of the time. Without it, ${pc(pair.p0)}. This is a pattern, not proof. Try doing them back to back.`, null);
    let md = null;
    for (const h of act) {
      if (isWeekly(h)) continue; const on = [], off = [];
      for (const d in st.days) { const m = st.days[d].mood; if (!m || d === today || !isDue(h, d) || value(st, h, d) === REST) continue; (isDone(st, h, d) ? on : off).push(m); }
      if (on.length < 14 || off.length < 14) continue;
      const [a, va] = meanVar(on), [b, vb] = meanVar(off), g = a - b, t = g / Math.sqrt(Math.max(1e-6, va / on.length + vb / off.length));
      if (Math.abs(g) >= 0.5 && Math.abs(t) >= 3.4 && (!md || Math.abs(g) > Math.abs(md.g))) md = { h, g };
    }
    if (md) push(34, 'link', `Your mood runs ${md.g > 0 ? 'higher' : 'lower'} on ${md.h.name} days.`, `By ${Math.abs(md.g).toFixed(1)} out of 5. This is a pattern, not proof of a cause.`, null);
    const noTiny = act.filter(h => !h.tiny && !isUnit(h) && !isWeekly(h));
    if (act.length && noTiny.length && days <= 14 && !out.some(i => i.action && i.action.h === noTiny[0].id)) push(30, 'up', `Plan ${noTiny[0].name} for bad days.`, 'Pick a two minute version now. It keeps the run alive when you are tired.', { a: 'edit', label: 'Set a small version', h: noTiny[0].id });
    out.forEach(i => { i.h = i.action && i.action.h || ''; i.key = i.kind + ':' + i.text.replace(/\d+/g, '#'); });
    return out.sort((x, y) => y.p - x.p);
  }

  // ---- text and CSV ----
  function csv(st) {
    const q = s => { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const all = new Set([...Object.keys(st.log), ...Object.keys(st.days)]);
    const rows = [['Date', ...st.habits.map(h => h.name + (isUnit(h) ? ` (${h.unit})` : '')), 'Mood', 'Energy', 'Sleep hours', 'Note', ...st.metrics.map(m => m.name)].map(q).join(',')];
    for (const m of st.metrics) for (const d in m.log) all.add(d);
    for (const d of [...all].sort()) {
      const y = st.days[d] || {};
      rows.push([d, ...st.habits.map(h => { const v = value(st, h, d); return v === REST ? 'rest' : v === TINY && !isUnit(h) ? 'small' : v || ''; }), y.mood || '', y.energy || '', y.sleep || '', q(y.note || ''), ...st.metrics.map(m => m.log[d] ?? '')].join(','));
    }
    return rows.join('\r\n');
  }
  function report(st, today) {
    const L = ['My habit report, ' + today, ''];
    for (const n of [7, 30, 90]) { const o = overall(st, add(today, 1 - n), today, today); if (o.pct !== null) L.push(`Last ${n} days: ${pc(o.pct)} done`); }
    L.push('', 'Habits:');
    for (const h of st.habits.filter(h => !h.archived)) {
      const s = streak(st, h, today), r = rate(st, h, add(today, -29), today, today);
      L.push(`- ${h.name}: ${r.pct === null ? 'no data yet' : pc(r.pct) + ' in 30 days'}, run ${s.cur} ${s.unit}s, best ${s.best}, strength ${Math.round(strength(st, h, today) * 100)}/100${h.cue ? ', when: ' + h.cue : ''}`);
    }
    const ins = insights(st, today).slice(0, 6);
    if (ins.length) { L.push('', 'Patterns:'); ins.forEach(i => L.push('- ' + i.text + ' ' + i.why)); }
    const g = st.goals.filter(g => !g.steps.length || g.steps.some(s => !s.done));
    if (g.length) { L.push('', 'Goals:'); g.forEach(x => L.push(`- ${x.name}${x.due ? ' by ' + x.due : ''}: ${x.steps.filter(s => s.done).length} of ${x.steps.length} steps done`)); }
    const nk = Object.keys(st.days).sort().slice(-14).filter(d => st.days[d].note);
    if (nk.length) { L.push('', 'Recent notes:'); nk.forEach(d => L.push(`- ${d}: ${st.days[d].note}`)); }
    return L.join('\n');
  }

  // ---- making and checking data ----
  const uid = () => 'x' + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 6);
  function habit(o) {
    return Object.assign({ id: uid(), name: 'New habit', color: 0, type: 'check', target: 1, unit: '', step: 1, sched: { kind: 'daily', days: [1, 2, 3, 4, 5], times: 3, every: 2 }, part: 'any', cue: '', tiny: '', why: '', remind: [], created: '2026-12-25', archived: '', pauses: [], past: [] }, o);
  }
  const DATA_V = 2; // Raise this when the saved data changes shape. Sync then refuses to overwrite newer data.
  function blank() {
    return {
      app: 'dailygrid', v: DATA_V, rev: 0, updated: 0, habits: [], log: {}, at: {}, notes: {}, days: {}, todos: [], metrics: [], goals: [], reviews: {}, focus: [], timer: null,
      settings: { theme: 'auto', weekStart: 0, dayEnd: 0, rests: 2, nudgeOn: true, nudge: '21:00', reviewOn: true, reviewDay: 6, reviewTime: '19:00', game: true, setupHidden: false, lastExport: '', main: [], ydayHidden: '', snooze: {}, change: '', changeWeek: '', openOnly: false }
    };
  }
  // Read any backup safely: fix wrong types, drop junk, fill what is missing.
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || raw.app !== 'dailygrid' || !Array.isArray(raw.habits)) throw new Error('This file is not a Daily Grid backup.');
    const st = blank(), isD = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(dn(s)) && ds(dn(s)) === s;
    const str = (s, n) => typeof s === 'string' ? s.slice(0, n || 200) : '', num = (n, f) => typeof n === 'number' && isFinite(n) ? n : f;
    const isT = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s), id = s => typeof s === 'string' && /^[\w-]{1,40}$/.test(s) && !(s in Object.prototype) ? s : uid();
    const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {}, arr = a => Array.isArray(a) ? a : [];
    st.rev = num(raw.rev, 0); st.updated = Math.min(num(raw.updated, 0), Date.now() + DAY);
    const sch = s => { s = obj(s); const o = { kind: ['daily', 'days', 'week', 'every'].includes(s.kind) ? s.kind : 'daily', days: [...new Set(arr(s.days).filter(x => Number.isInteger(x) && x >= 0 && x < 7))], times: clamp(Math.floor(num(s.times, 3)), 1, 7), every: clamp(Math.floor(num(s.every, 2)), 1, 365) }; if (o.kind === 'days' && !o.days.length) o.kind = 'daily'; if (isD(s.anchor)) o.anchor = s.anchor; return o; };
    const seen = new Set();
    st.habits = raw.habits.filter(h => h && typeof h === 'object').map(h => {
      let hid = id(h.id); if (seen.has(hid)) hid = uid(); seen.add(hid);
      return habit({
        id: hid, name: str(h.name, 60) || 'Habit', color: clamp(Math.floor(num(h.color, 0)), 0, 7), type: ['check', 'count', 'time', 'quit'].includes(h.type) ? h.type : 'check',
        target: Math.max(0.01, num(h.target, 1)), unit: str(h.unit, 20), step: Math.max(0.01, num(h.step, 1)),
        sched: sch(h.sched), past: arr(h.past).filter(p => p && isD(p.to)).map(p => Object.assign({ to: p.to, sched: sch(p.sched) }, num(p.target, 0) > 0 ? { target: Math.max(0.01, p.target) } : {})).sort((a, b) => a.to < b.to ? -1 : 1).slice(-20),
        part: ['any', 'morning', 'afternoon', 'evening'].includes(h.part) ? h.part : 'any', cue: str(h.cue), tiny: str(h.tiny), why: str(h.why), remind: arr(h.remind).filter(isT).slice(0, 6),
        created: isD(h.created) ? h.created : todayStr(st), archived: isD(h.archived) ? h.archived : '', pauses: arr(h.pauses).filter(p => p && isD(p.from)).map(p => ({ from: p.from, to: isD(p.to) ? p.to : '' }))
      });
    });
    const known = new Set(st.habits.map(h => h.id));
    const table = (src, ok, conv) => { const o = {}; for (const d in obj(src)) if (isD(d)) for (const k in obj(src[d])) if (known.has(k) && ok(src[d][k])) (o[d] = o[d] || {})[k] = conv ? conv(src[d][k]) : src[d][k]; return o; };
    st.log = table(raw.log, v => typeof v === 'number' && isFinite(v) && (v === REST || v > 0));
    st.at = table(raw.at, v => Number.isInteger(v) && v >= 0 && v < 1440);
    st.notes = table(raw.notes, v => typeof v === 'string' && v, v => v.slice(0, 2000));
    for (const d in obj(raw.days)) if (isD(d)) { const y = obj(raw.days[d]), r = {}; for (const k of ['mood', 'energy']) if (y[k] >= 1 && y[k] <= 5) r[k] = Math.round(y[k]); if (num(y.sleep, 0) > 0) r.sleep = Math.min(24, y.sleep); if (str(y.note)) r.note = str(y.note, 5000); if (Object.keys(r).length) st.days[d] = r; }
    st.todos = arr(raw.todos).filter(t => t && str(t.text)).map(t => ({ id: id(t.id), text: str(t.text, 300), due: isD(t.due) ? t.due : '', done: isD(t.done) ? t.done : '' }));
    st.metrics = arr(raw.metrics).filter(m => m && str(m.name)).map(m => { const o = { id: id(m.id), name: str(m.name, 60), unit: str(m.unit, 20), target: num(m.target, null), log: {} }; for (const d in obj(m.log)) if (isD(d) && typeof m.log[d] === 'number' && isFinite(m.log[d])) o.log[d] = m.log[d]; return o; });
    st.goals = arr(raw.goals).filter(g => g && str(g.name)).map(g => ({ id: id(g.id), name: str(g.name, 100), why: str(g.why, 300), due: isD(g.due) ? g.due : '', steps: arr(g.steps).filter(s => s && str(s.text)).map(s => ({ id: id(s.id), text: str(s.text), done: !!s.done })), habits: arr(g.habits).filter(x => known.has(x)) }));
    for (const w in obj(raw.reviews)) if (isD(w)) { const r = obj(raw.reviews[w]); st.reviews[w] = { good: str(r.good, 2000), hard: str(r.hard, 2000), next: str(r.next, 2000) }; }
    st.focus = arr(raw.focus).filter(f => f && isD(f.d) && num(f.m, 0) > 0).map(f => ({ d: f.d, h: known.has(f.h) ? f.h : '', m: f.m }));
    const t = raw.timer; if (t && typeof t === 'object') st.timer = { h: known.has(t.h) ? t.h : '', mins: Math.max(0, num(t.mins, 0)), start: num(t.start, 0), elapsed: Math.max(0, num(t.elapsed, 0)) };
    const s = obj(raw.settings), S = st.settings;
    if (['auto', 'light', 'dark'].includes(s.theme)) S.theme = s.theme;
    S.weekStart = s.weekStart === 1 ? 1 : 0; S.dayEnd = clamp(Math.floor(num(s.dayEnd, 0)), 0, 5); S.rests = clamp(Math.floor(num(s.rests, 2)), 0, 31);
    for (const k of ['nudgeOn', 'reviewOn', 'game', 'setupHidden']) if (typeof s[k] === 'boolean') S[k] = s[k];
    for (const k of ['nudge', 'reviewTime']) if (isT(s[k])) S[k] = s[k];
    S.reviewDay = clamp(Math.floor(num(s.reviewDay, 6)), 0, 6); S.lastExport = isD(s.lastExport) ? s.lastExport : '';
    S.main = arr(s.main).filter(x => known.has(x)).slice(0, 3); S.ydayHidden = isD(s.ydayHidden) ? s.ydayHidden : ''; S.openOnly = s.openOnly === true;
    for (const k in obj(s.snooze)) if (isD(s.snooze[k]) && k.length < 200) S.snooze[k] = s.snooze[k];
    S.change = str(s.change, 300); S.changeWeek = isD(s.changeWeek) ? s.changeWeek : '';
    return st;
  }
  // ---- sync: join changes made on two devices ----
  // b = last version both had, l = this device, r = the other one. A change beats no change. If both changed the same thing, the newer save wins.
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const same = (x, y) => x === y || JSON.stringify(sorted(x)) === JSON.stringify(sorted(y));
  function sorted(x) { return Array.isArray(x) ? x.map(sorted) : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x; }
  function m3(b, l, r, mine) {
    if (same(l, r)) return l;
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    if (isObj(l) && isObj(r)) { const o = {}, q = isObj(b) ? b : {}; for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) { const v = m3(q[k], l[k], r[k], mine); if (v !== undefined) o[k] = v; } return o; }
    if (Array.isArray(l) && Array.isArray(r) && [...l, ...r].every(x => isObj(x) && x.id)) return byId(Array.isArray(b) ? b : [], l, r, mine);
    if (Array.isArray(l) && Array.isArray(r) && [...l, ...r].every(x => isObj(x) && !x.id)) {
      const k = x => JSON.stringify(sorted(x)), B = new Set((Array.isArray(b) ? b : []).map(k)), Lk = new Set(l.map(k)), Rk = new Set(r.map(k)), out = [], had = new Set();
      for (const x of [...l, ...r]) { const q = k(x); if (had.has(q)) continue; had.add(q); if (B.has(q) && (!Lk.has(q) || !Rk.has(q))) continue; out.push(x); }
      return out;
    }
    if (l === undefined) return r; if (r === undefined) return l; // edited here, deleted there: keep the edit
    return mine ? l : r;
  }
  function byId(b, l, r, mine) {
    const M = a => new Map(a.map(x => [x.id, x])), B = M(b), A = M(l), R = M(r);
    const common = a => a.filter(x => A.has(x.id) && R.has(x.id) && B.has(x.id)).map(x => x.id).join();
    const lm = common(l) !== common(b), rm = common(r) !== common(b), first = lm && !rm ? l : rm && !lm ? r : mine ? l : r, rest = first === l ? r : l;
    const out = []; for (const id of new Set([...first, ...rest].map(x => x.id))) { const v = m3(B.get(id), A.get(id), R.get(id), mine); if (v !== undefined) out.push(v); }
    return out;
  }
  // Two level tables (day, then habit) so clearing the last tick of a day never drops a tick made elsewhere that day.
  function table3(b, l, r, mine) { const o = {}; for (const d of new Set([...Object.keys(l), ...Object.keys(r)])) { const v = m3(b[d] || {}, l[d] || {}, r[d] || {}, mine); if (Object.keys(v).length) o[d] = v; } return o; }
  function bag3(b, l, r) { const n = new Map(), key = x => JSON.stringify(sorted(x)), c = (a, w) => a.forEach(x => { const k = key(x); n.set(k, (n.get(k) || 0) + w); }); c(l, 1); c(r, 1); c(b, -1); const out = []; n.forEach((v, k) => { for (let i = 0; i < v; i++) out.push(JSON.parse(k)); }); return out.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0); }
  function merge(b, l, r) {
    const mine = l.updated >= r.updated, q = b || blank(), o = Object.assign({}, l);
    for (const k of ['log', 'at', 'notes', 'days']) o[k] = table3(q[k], l[k], r[k], mine);
    for (const k of ['habits', 'todos', 'metrics', 'goals']) o[k] = byId(q[k], l[k], r[k], mine);
    o.reviews = m3(q.reviews, l.reviews, r.reviews, mine); o.settings = m3(b ? q.settings : {}, l.settings, r.settings, mine);
    o.focus = bag3(q.focus, l.focus, r.focus); o.timer = same(l.timer, q.timer) ? r.timer : same(r.timer, q.timer) ? l.timer : mine ? l.timer : r.timer;
    o.updated = Math.max(l.updated, r.updated); o.rev = l.rev; return clean(o);
  }
  const isBlank = s => !s.habits.length && !Object.keys(s.log).length && !s.todos.length && !s.goals.length && !s.metrics.length && !Object.keys(s.days).length;
  const sameData = (x, y) => { const f = s => Object.assign({}, s, { rev: 0, updated: 0 }); return same(f(x), f(y)); };

  const api = { DATA_V, pad, dn, ds, add, diff, dow, round2, clamp, REST, TINY, todayStr, weekStart, isUnit, target, value, isDone, isWeekly, schedAt, weeklyAt, live, emptyRun, weekSummary, isPaused, isDue, cell, frac, weekCount, dayInfo, streak, strengthSeries, strength, rate, overall, restsUsed, setValue, tap, toggleFull, points, insights, missRun, usualMinute, hhmm, csv, report, uid, habit, blank, clean, merge, isBlank, sameData, WD, pc };
  if (typeof module !== 'undefined') module.exports = api; else root.L = api;
})(this);
