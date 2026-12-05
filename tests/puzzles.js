'use strict';
// Puzzle solutions on the maps (scripts/puzzles.py): ice you slide on, spin tiles, thin ice and cracked floors.
// Every stored route is re-walked here with its own copy of the movement rules, read from the drawn tiles alone (not
// from the solver), and the map page must draw it. Run: node tests/puzzles.js
const fs = require('fs'), path = require('path');
const { loadApp } = require('./harness');
const FILES = require('./files.json');
const fails = [];
const fail = m => fails.push(m);
const DIR = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const ARROW = { '→': 'R', '←': 'L', '↑': 'U', '↓': 'D' };
(async () => {
  const app = await loadApp(FILES);
  const { state } = app, renderSpot = app.get('renderSpot');
  const dir = path.join(__dirname, '..', 'data', 'itemmaps');
  const kinds = {}, found = [];
  for (const f of fs.readdirSync(dir)) {
    const lid = f.slice(0, -5);
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const m of d.maps) {
      (m.puzzles || []).forEach((p, i) => {
        const tag = `${lid} ${m.map} #${i} (${p.kind})`;
        kinds[p.kind] = (kinds[p.kind] || 0) + 1; found.push([lid, m, i]);
        const T = (x, y) => (x < 0 || y < 0 || x >= m.w || y >= m.h) ? '#' : m.tiles[y * m.w + x];
        const door = (x, y) => m.doors.some(([a, b]) => a === x && b === y);
        const person = (x, y) => (m.objects || []).some(o => o[0] === x && o[1] === y && o[2] !== 'person') || m.items.some(i => i.x === x && i.y === y);
        const open = (x, y) => !'#wflo'.includes(T(x, y)) && !person(x, y) && T(x, y) !== 'x';
        if (!p.steps.length) fail(`${tag}: no written steps`);
        const P = p.path;
        if (P[0][0] !== p.from[0] || P[0][1] !== p.from[1]) fail(`${tag}: route doesn't start at the way in`);
        if (p.kind === 'ice' || p.kind === 'spin') {
          // slide from each stop in the direction of the next, with the rules rebuilt from the tiles
          for (let k = 1; k < P.length; k++) {
            const [a, b] = [P[k - 1], P[k]];
            const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]);
            if ((dx && dy) || (!dx && !dy)) { fail(`${tag}: leg ${k} isn't a straight line`); break; }
            let d = Object.keys(DIR).find(c => DIR[c][0] === dx && DIR[c][1] === dy), [x, y] = a, spun = false, n = 0;
            for (;;) {
              const [ex, ey] = DIR[d], nx = x + ex, ny = y + ey;
              if (!open(nx, ny)) break;
              [x, y] = [nx, ny]; n++;
              if (door(x, y)) break;
              const t = T(x, y);
              if (t === 'i') continue;
              if (ARROW[t]) { d = ARROW[t]; spun = true; continue; }
              if (t === 'S') break;
              if (spun) continue;
              break;
            }
            if (x !== b[0] || y !== b[1]) { fail(`${tag}: from ${a} going ${dx},${dy} you end at ${x},${y}, not ${b}`); break; }
            if (p.steps.length !== P.length - 1) { fail(`${tag}: ${p.steps.length} steps for ${P.length - 1} legs`); break; }
          }
          // the last stop is next to the item, or on the way out
          const e = P[P.length - 1];
          if (p.goal === 'item') { if (Math.abs(e[0] - p.to[0]) + Math.abs(e[1] - p.to[1]) !== 1) fail(`${tag}: doesn't finish next to the item`); }
          else if (e[0] !== p.to[0] || e[1] !== p.to[1]) fail(`${tag}: doesn't finish at the way out`);
          if (p.kind === 'ice' && !P.some((q, k) => k && [...Array(Math.max(Math.abs(q[0] - P[k - 1][0]), Math.abs(q[1] - P[k - 1][1])) + 1).keys()].some(j => T(P[k - 1][0] + Math.sign(q[0] - P[k - 1][0]) * j, P[k - 1][1] + Math.sign(q[1] - P[k - 1][1]) * j) === 'i'))) fail(`${tag}: no ice on the route`);
        } else {
          const seen = new Set();
          let thinSteps = 0;
          P.forEach((q, k) => {
            const key = q.join(',');
            if (k && Math.abs(q[0] - P[k - 1][0]) + Math.abs(q[1] - P[k - 1][1]) !== 1) fail(`${tag}: step ${k} isn't one tile`);
            const t = T(q[0], q[1]);
            if ('#wflox'.includes(t) && k) fail(`${tag}: step ${k} is on ${t} at ${key}`);
            if ((t === 'k' || t === 't') && seen.has(key)) fail(`${tag}: steps on ${key} twice`);
            if (t === 'k' || t === 't') seen.add(key);
            if (t === 't') thinSteps++;
          });
          if (p.kind === 'cracked' && ![...seen].length) fail(`${tag}: no cracked floor on the route`);
          if (p.kind === 'cracked') {
            const e = P[P.length - 1];
            if (p.goal === 'item' ? Math.abs(e[0] - p.to[0]) + Math.abs(e[1] - p.to[1]) > 1 : (e[0] !== p.to[0] || e[1] !== p.to[1])) fail(`${tag}: doesn't finish at the goal`);
          }
          if (p.kind === 'thin') {
            // every thin tile of the room is walked exactly once, patch by patch (the stairs need all of it)
            let all = 0; for (const c of m.tiles) if (c === 't') all++;
            if (thinSteps !== all) fail(`${tag}: walks ${thinSteps} thin tiles of ${all}`);
            if (seen.size !== all) fail(`${tag}: ${seen.size} different thin tiles of ${all}`);
            if (!(p.parts || []).length) fail(`${tag}: no patches listed`);
          }
        }
      });
    }
  }
  console.log(`${found.length} puzzle routes: ${JSON.stringify(kinds)}`);
  for (const k of ['ice', 'thin', 'cracked']) if (!kinds[k]) fail(`no ${k} puzzle found: the solver found nothing`);
  // the map page draws the route, its steps, and the list of puzzles
  for (const [lid, m, i] of found) {
    for (const hash of [`pz:${m.map}:${i}`, 'all']) {
      app.ctx.location.hash = `#/spot/${lid}/${hash}`;
      await renderSpot(lid, hash);
      const h = app.view.innerHTML || '';
      if (!h.includes('class="spotpuzzles"')) fail(`${lid} ${m.map}: no puzzle buttons`);
      if (hash !== 'all') {
        if (!h.includes('stroke="var(--map-puzzle)"')) fail(`${lid} ${m.map} #${i}: route not drawn`);
        if (!h.includes('class="card spotpuzzle"')) fail(`${lid} ${m.map} #${i}: no written steps`);
        if ((h.match(/<svg class="spotmap"/g) || []).length !== 1) fail(`${lid} ${m.map} #${i}: not one map`);
      }
    }
  }
  if (fails.length) { console.error(fails.slice(0, 40).join('\n')); console.error(`${fails.length} problems`); process.exit(1); }
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
