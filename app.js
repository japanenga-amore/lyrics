{
const $ = id => document.getElementById(id), KEY = 'lyrics-tool-v1';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const defSizes = () => Object.fromEntries(Object.entries(SIZE).map(([k, v]) => [k, v.def]));
const uid = () => Math.random().toString(36).slice(2, 10);
let state, view = 'preview', ready = false, gone = null, toastT;

/* ---------- 資料 ---------- */
function splitLines(src, tpl) {
  const paras = src.replace(/\r/g, '').split(/\n[ \t　]*\n+/).map(p => p.split('\n').map(s => s.trimEnd()).filter(s => s.trim())).filter(p => p.length);
  const lines = paras.flat(), n = lines.length;
  let breaks;
  if (paras.length === 3) breaks = [paras[0].length, paras[0].length + paras[1].length];
  else if (tpl === '2.5') { const a = Math.round(n / 2.5); breaks = [a, a * 2]; }
  else { const a = Math.ceil(n / 3); breaks = [a, a * 2]; }
  return {lines, breaks: breaks.filter(b => b > 0 && b < n)};
}
const rows = t => t.replace(/\r/g, '').split('\n').map(r => r.trimEnd()).filter(r => r.trim());
// 三個欄位各是一段；沒有改動的句子保留原本的注音和翻譯
function applyParts(s) {
  const old = new Map(); s.lines.forEach(l => { const k = plain(l.ja); old.set(k, [...(old.get(k) || []), l]); });
  s.lines = []; s.breaks = [];
  s.parts.forEach(p => {
    const r = rows(p); if (r.length && s.lines.length) s.breaks.push(s.lines.length);
    r.forEach(line => { const mark = /^\s*[＊*※]/.test(line), raw = mark ? line.replace(/^\s*[＊*※][\s　]*/, '') || line : line; const ja = tokenize(raw), q = old.get(plain(ja)), o = q && (q.length > 1 ? q.shift() : q[0]); const l = o ? structuredClone(o) : {ja, zh: ''}; if (mark) l.mark = true; else delete l.mark; s.lines.push(l); });
  });
}
// 依分段位置把現有句子放回三個欄位（範例和舊版存檔用）；多於三段時併入第三格
function partsOf(lines, breaks) {
  const out = [[], [], []]; let p = 0;
  lines.forEach((l, i) => { if (breaks.includes(i)) p = Math.min(2, p + 1); out[p].push(plain(l.ja)); });
  return out.map(r => r.join('\n'));
}
function newSong(sizes) { return {id: uid(), title: [], singer: [], parts: ['', '', ''], tpl: '3', lines: [], breaks: [], fill: true, leadAuto: true, sizes: {...(sizes || defSizes())}}; }
function fromSample(d) {
  const s = newSong(); s.title = tokenize(d.title); s.singer = tokenize(d.singer); s.tpl = d.tpl;
  s.lines = d.text.split('\n').map(r => { const [ja, zh] = r.split('|'); return {ja: tokenize(ja), zh}; });
  s.breaks = splitLines(s.lines.map(l => plain(l.ja)).join('\n'), s.tpl).breaks; s.parts = partsOf(s.lines, s.breaks); return s;
}
// 讀進來的資料一律重新整理成已知格式，壞掉的檔案不會弄壞畫面
function clean(o, version) {
  const str = v => typeof v === 'string' ? v : '';
  const toks = a => (Array.isArray(a) ? a : []).filter(k => k && str(k.t)).map(k => typeof k.r === 'string' ? {t: k.t, r: k.r, ...(k.off === true && {off: true})} : {t: k.t});
  const s = newSong();
  s.title = toks(o?.title); s.singer = typeof o?.singer === 'string' ? tokenize(o.singer === '範例' ? '範例[はんれい]' : o.singer) : toks(o?.singer); s.tpl = o?.tpl === '2.5' ? '2.5' : '3';
  s.lines = (Array.isArray(o?.lines) ? o.lines : []).map(l => ({ja: toks(l?.ja), zh: str(l?.zh), ...(typeof l?.star === 'boolean' ? {star: l.star} : {})})).filter(l => l.ja.length);
  s.breaks = (Array.isArray(o?.breaks) ? o.breaks : []).filter(b => Number.isInteger(b) && b > 0 && b < s.lines.length);
  s.parts = Array.isArray(o?.parts) ? [0, 1, 2].map(i => str(o.parts[i])) : partsOf(s.lines, s.breaks); applyParts(s);
  s.fill = o?.fill !== false; s.leadAuto = typeof o?.leadAuto === 'boolean' ? o.leadAuto : !(Number(o?.sizes?.lead) && Number(o.sizes.lead) !== 100);
  for (const k in SIZE) { const v = Number(o?.sizes?.[k]); if (v) s.sizes[k] = Math.min(SIZE[k].max, Math.max(SIZE[k].min, v)); }
  // 第 1 版的預設是日文 17、注音 9；沒改過的歌換成新預設
  if (!(version >= 2) && s.sizes.ja === 17 && s.sizes.ruby === 9) { s.sizes.ja = SIZE.ja.def; s.sizes.ruby = SIZE.ruby.def; }
  if (/^[a-z0-9]{4,12}$/.test(o?.id)) s.id = o.id;
  return s;
}
const cur = () => state.songs.find(s => s.id === state.cur) || state.songs[0];
const nameOf = s => plain(s.title) || '未命名的歌';
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast('這台裝置無法自動保存，請先匯出備份'); } }
function load(d) {
  try { d ||= JSON.parse(localStorage.getItem(KEY)); } catch {}
  const songs = Array.isArray(d?.songs) ? d.songs.map(s => clean(s, d.v)) : [];
  state = songs.length ? {songs, cur: d.cur} : {songs: SAMPLES.map(fromSample)};
  state.cur = cur().id; state.v = 2;
}

/* ---------- 畫面 ---------- */
function drawSongs() {
  $('songs').innerHTML = state.songs.map(s => `<button data-id="${s.id}" aria-current="${s.id === cur().id}">${esc(nameOf(s))}</button>`).join('');
  $('songs').querySelector('[aria-current=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}
function drawPanel() {
  const s = cur(); $('title').value = plain(s.title); $('singer').value = plain(s.singer); drawParts(true);
  document.querySelectorAll('[name=tpl]').forEach(r => r.checked = r.value === s.tpl); drawSizes();
}
function drawParts(fill) {
  const s = cur(), names = ['第一段', '第二段', s.tpl === '2.5' ? '後半段' : '第三段'];
  names.forEach((n, i) => { $('pn' + i).textContent = n; $('p' + i).placeholder = `貼上${n}，一句一行`; if (fill) $('p' + i).value = s.parts[i]; });
  // 整首歌都貼在第一格時，才提供自動分段
  $('spread').hidden = !(/\n[ \t　]*\n/.test(s.parts[0].trim()) && !s.parts[1].trim() && !s.parts[2].trim());
}
const shownSizes = s => ready && s.fill && s.lines.length ? pageLayout(s).sizes : s.sizes;
function drawSizes() {
  // 自動填滿時，滑桿顯示實際採用的大小
  const s = cur(), v = shownSizes(s); $('fill').checked = s.fill; $('leadAuto').checked = s.leadAuto; $('leadAuto').disabled = !s.fill;
  for (const k in SIZE) { $('r-' + k).value = v[k]; if (document.activeElement !== $('n-' + k)) $('n-' + k).value = v[k]; }
}
function drawPreview() {
  if (!ready) return;
  const s = cur(), {pages, sizes} = pageLayout(s), n = v => v.toFixed(2);
  $('preview').innerHTML = pages.map((items, p) => `<svg viewBox="0 0 ${PAGE.w} ${PAGE.h}" role="group" aria-label="第 ${p + 1} 頁">` + items.map(it => {
    const cls = {title: 'b', ja: '', zh: 'tc'}[it.kind];
    const text = (t, x, y, size, c = cls) => `<text class="${c}" x="${n(x)}" y="${n(y)}" font-size="${size}">${esc(t)}</text>`;
    if (it.kind === 'zh') return `<g role="button" tabindex="0" data-zh="${it.li}" aria-label="修改翻譯"><rect class="hit" x="${n(it.x0 - 3)}" y="${n(it.y - it.size)}" width="${n(Math.max(it.row.w, 60) + 6)}" height="${n(it.size * 1.3)}"/>${it.row.items.map(k => text(k.t, it.x0 + k.x, it.y, it.size)).join('')}</g>`;
    return (it.star ? text('＊', starAt(it).x, it.y, starAt(it).size) : '') + it.row.items.map(k => {
      const body = text(k.t, it.x0 + k.x, it.y, it.size) + (k.r ? text(k.r, it.x0 + k.rx, it.y - it.size * .98, it.ruby) : '');
      if (k.r === undefined) return body;
      const x = Math.min(k.x, k.r ? k.rx : k.x), w = Math.max(k.w, k.rw);
      return `<g role="button" tabindex="0" data-li="${it.kind === 'title' ? 't' : it.li}" data-ti="${k.ti}" aria-label="修改 ${esc(k.t)} 的注音"><rect class="hit" x="${n(it.x0 + x)}" y="${n(it.y - it.size - it.ruby)}" width="${n(w)}" height="${n(it.size * 1.2 + it.ruby)}"/>${body}</g>`;
    }).join('');
  }).join('') + '</svg>').join('');
  const cut = s.fill ? [] : Object.keys(SIZE).filter(k => sizes[k] !== s.sizes[k]); drawSizes();
  for (const k in SIZE) $('a-' + k).textContent = cut.includes(k) ? `實際 ${sizes[k]}` : '';
  $('over').textContent = pages.length > 1 ? `歌詞較長，縮到好讀的最小字體後仍需 ${pages.length} 頁` : s.fill && s.lines.length ? '日文已自動放到最大' : cut.length ? '已自動縮到一頁' : '';
}
function drawLines() {
  const s = cur(), head = headOf(s), stars = starsOf(s);
  const ruby = (toks, li) => toks.map((k, ti) => k.r === undefined ? esc(k.t) : `<button data-li="${li}" data-ti="${ti}" aria-label="修改 ${esc(k.t)} 的注音"><ruby>${esc(k.t)}<rt>${esc(k.r) || '＋'}</rt></ruby></button>`).join('');
  $('lines').innerHTML = !s.lines.length ? '<p class="empty">先在輸入畫面貼上日文歌詞，這裡就會出現每一句。</p>' :
    (head.length ? `<div class="ln"><p class="ja" lang="ja">${ruby(head, 't')}</p><p class="note">點漢字可以改注音</p></div>` : '') +
    s.lines.map((l, i) => `<div class="ln${s.breaks.includes(i) ? ' start' : ''}"><p class="ja" lang="ja">${ruby(l.ja, i)}</p><input data-line="${i}" aria-label="第 ${i + 1} 句的中文" placeholder="中文翻譯" value="${esc(l.zh)}"><div class="lnbar"><label class="star"><input type="checkbox" data-star="${i}"${stars[i] ? ' checked' : ''}>日文標＊</label><button class="text" data-again="${i}">重新產生這句</button></div></div>`).join('');
}
function setView(v) {
  view = v; document.body.dataset.m = v; const d = v === 'input' ? 'preview' : v;
  $('preview').hidden = d !== 'preview'; $('lines').hidden = d !== 'lines';
  document.querySelectorAll('.mobile-tabs [data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v));
  document.querySelectorAll('.desk-tabs [data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === d));
}
function redraw(all) { if (all) { drawSongs(); drawPanel(); } drawPreview(); drawLines(); save(); }
function toast(t, undo) {
  clearTimeout(toastT); $('toast').firstElementChild.textContent = t; $('undo').hidden = !undo; $('toast').hidden = false;
  toastT = setTimeout(() => { $('toast').hidden = true; gone = null; }, undo ? 15000 : 5000);
}

/* ---------- 操作 ---------- */
$('sizes').innerHTML = Object.entries(SIZE).map(([k, v]) => `<div class="size"><label for="r-${k}">${v.name}${v.unit ? ` ${v.unit}` : ''}<small id="a-${k}"></small></label><input type="range" id="r-${k}" data-k="${k}" min="${v.min}" max="${v.max}" step="${v.step || .5}"><input type="number" id="n-${k}" data-k="${k}" min="${v.min}" max="${v.max}" step="${v.step || .5}" aria-label="${v.name}${v.unit ? '百分比' : '字體大小'}"></div>`).join('');
$('sizes').addEventListener('input', e => {
  const k = e.target.dataset.k, v = Number(e.target.value); if (!v || v < SIZE[k].min || v > SIZE[k].max) return;
  const s = cur();
  if (s.fill && k === 'lead') s.leadAuto = false; // 行距由使用者決定，日文在這個行距下放到最大
  else if (s.fill && (k === 'ja' || k === 'zh')) { s.sizes = {...shownSizes(s)}; s.fill = false; toast('已改成手動大小。想再自動放大，請勾選「日文自動放到最大，填滿一頁」'); }
  s.sizes[k] = v; drawPreview(); drawSizes(); save();
});
$('sizes').addEventListener('focusout', () => setTimeout(drawSizes));
$('fill').onchange = e => { const s = cur(); if (!e.target.checked) s.sizes = {...shownSizes(s)}; s.fill = e.target.checked; drawPreview(); drawSizes(); save(); };
$('leadAuto').onchange = e => { const s = cur(); if (!e.target.checked) s.sizes.lead = shownSizes(s).lead; s.leadAuto = e.target.checked; drawPreview(); drawSizes(); save(); };
$('sizeReset').onclick = () => { Object.assign(cur(), {sizes: defSizes(), fill: true, leadAuto: true}); drawPreview(); drawSizes(); save(); };
$('sizeAll').onclick = () => { state.songs.forEach(s => { s.sizes = {...cur().sizes}; s.fill = cur().fill; s.leadAuto = cur().leadAuto; }); save(); toast('已套用到所有歌曲'); };
// 改名字時，沒有變動的漢字保留原本的注音
const retitle = (toks, v) => { const old = new Map(toks.filter(k => k.r).map(k => [k.t, k.r])); return tokenize(v).map(k => k.r === '' && old.has(k.t) ? {...k, r: old.get(k.t)} : k); };
$('title').oninput = e => { const s = cur(); s.title = retitle(s.title, e.target.value); drawSongs(); redraw(); };
$('singer').oninput = e => { const s = cur(); s.singer = retitle(s.singer, e.target.value); redraw(); };
$('parts').oninput = e => { const s = cur(); s.parts[+e.target.dataset.p] = e.target.value; applyParts(s); drawParts(); redraw(); };
$('spread').onclick = () => { const s = cur(), {lines, breaks} = splitLines(s.parts[0], s.tpl); s.parts = partsOf(lines.map(t => ({ja: [{t}]})), breaks); applyParts(s); drawParts(true); redraw(); };
document.querySelectorAll('[name=tpl]').forEach(r => r.onchange = () => { const s = cur(); s.tpl = r.value; drawParts(); save(); });

/* ---------- Gemini ---------- */
const KEYS = {key: 'lyrics-tool-key', model: 'lyrics-tool-model'};
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem(KEYS[k]) || ''; v ? localStorage.setItem(KEYS[k], v) : localStorage.removeItem(KEYS[k]); } catch {} return v || ''; };
const modelNow = () => AI.models[pref('model')] ? pref('model') : Object.keys(AI.models)[0];
let running = null, memKey = '';
const keyNow = () => pref('key') || memKey;
$('models').innerHTML = Object.entries(AI.models).map(([id, n], i) => `<label><input type="radio" name="model" value="${id}">${n}${i ? '' : '（建議）'}</label>`).join('');
function openSettings(msg) {
  $('apiKey').value = keyNow(); document.querySelectorAll('[name=model]').forEach(r => r.checked = r.value === modelNow());
  $('keyMsg').textContent = msg || ''; $('setDlg').showModal();
}
$('setOpen').onclick = () => openSettings(); $('setOpen').hidden = !!window.claude; // 預覽版不能連外，不在那裡收金鑰
$('models').onchange = e => pref('model', e.target.value);
$('keyDel').onclick = () => { memKey = ''; pref('key', ''); $('apiKey').value = ''; $('keyMsg').textContent = '已從這台裝置刪除金鑰。'; };
$('keySave').onclick = async () => {
  const k = $('apiKey').value.trim(); if (!k) { $('keyMsg').textContent = '請先貼上金鑰。'; return; }
  if (/[^\x21-\x7e]/.test(k)) { $('keyMsg').textContent = '金鑰裡有空格或中文字，請重新複製一次。'; return; }
  memKey = k; pref('key', k); $('keySave').disabled = true; $('keyMsg').textContent = '正在測試連線';
  try { await aiTest(k, modelNow()); $('keyMsg').textContent = '連線成功，可以開始使用。'; } catch (e) { $('keyMsg').textContent = e.message; }
  $('keySave').disabled = false;
};
const lacks = toks => toks.some(k => k.r === '' && !k.off);
async function generate(only) {
  if (running) { if (!only) running.abort(); return; }
  const s = cur(), note = t => { $('genNote').textContent = t; if (only) toast(t); };
  if (window.claude) return note('這個預覽版連不到 Gemini，請改用正式網址。');
  if (!s.lines.length) return note('請先貼上日文歌詞。');
  if (!keyNow()) return openSettings('第一次使用，請先貼上 Google 金鑰。');
  // 平常只補空白的部分；全部都有了才整首重做，而且可以復原
  let todo = only || s.lines.filter(l => !l.zh.trim() || lacks(l.ja)), heads = only ? [] : [s.title, s.singer].filter(lacks);
  const redo = !only && !todo.length && !heads.length; if (redo) { todo = s.lines; heads = [s.title, s.singer].filter(t => kanjiOf(t).length); }
  const force = redo || !!only, before = structuredClone(s), jobs = [], same = new Map();
  heads.forEach(toks => jobs.push({head: true, toks, to: [{ja: toks}]}));
  todo.forEach(l => { const k = plain(l.ja), j = same.get(k); if (j) return j.to.push(l); const n = {head: false, toks: l.ja, to: [l]}; same.set(k, n); jobs.push(n); });
  running = new AbortController(); $('gen').textContent = '停止'; let via = ''; const t0 = Date.now(), tick = () => note(`正在處理 ${todo.length} 句，已經 ${Math.round((Date.now() - t0) / 1000)} 秒。${via}`), timer = only ? 0 : setInterval(tick, 1000); tick();
  let res;
  try { res = await aiRun(jobs, {key: keyNow(), model: modelNow(), signal: running.signal, onSwitch: n => { via = `剛才忙線，已改用 ${n}。`; tick(); }}); }
  catch (e) { console.error(e); res = {done: new Map(), error: {message: '發生沒料到的問題，歌詞都還在。請再按一次。'}, note: ''}; }
  clearInterval(timer); running = null; $('gen').textContent = '產生注音與翻譯';
  // 等待期間使用者可能改過歌詞，只寫回內容仍相同的句子
  for (const [j, a] of res.done) for (const l of j.to) {
    if (!state.songs.includes(s)) break;
    kanjiOf(l.ja).forEach((k, i) => { if (!k.off && (force || !k.r)) k.r = a.r[i]; });
    if (!j.head && (force || !l.zh.trim())) l.zh = a.zh;
  }
  redraw();
  const left = jobs.length - res.done.size;
  note([res.error?.message, res.error?.kind === 'stop' ? '' : res.done.size ? (left ? `完成 ${res.done.size} 句，還有 ${left} 句沒有結果，可以再按一次或手動填寫。` : '完成了。AI 可能標錯注音，輸出前請看過一遍。') : (res.error ? '' : 'Gemini 沒有提供結果，可以再按一次或手動填寫。'), res.error ? '' : res.note].filter(Boolean).join(''));
  if (res.error?.kind === 'key') openSettings(res.error.message);
  if (force && res.done.size) { toast(only ? '已重新產生這句' : '已重新產生整首歌', true); gone = {back: before}; }
}
$('gen').onclick = () => generate();
document.addEventListener('click', e => { const v = e.target.closest('[data-view]'); if (v) setView(v.dataset.view); if (e.target.closest('.close')) e.target.closest('dialog').close(); });
$('songs').onclick = e => { if ($('songs').dataset.moved) return; const b = e.target.closest('button'); if (b) { state.cur = b.dataset.id; redraw(true); } };
$('add').onclick = () => { const s = newSong(cur().sizes); s.fill = cur().fill; s.leadAuto = cur().leadAuto; state.songs.push(s); state.cur = s.id; setView('input'); redraw(true); $('title').focus(); };
// 拖動排序：上方的歌名用滑鼠左右拖，「排序」視窗用把手上下拖（手機也能用）
function sortable(box, pick, vertical, done) {
  let it = null, start = 0, moved = false;
  const at = e => vertical ? e.clientY : e.clientX;
  box.addEventListener('pointerdown', e => { it = e.button === 0 ? pick(e) : null; start = at(e); moved = false; });
  box.addEventListener('pointermove', e => {
    if (!it) return;
    if (!moved) { if (Math.abs(at(e) - start) < 6) return; moved = true; it.classList.add('drag'); try { box.setPointerCapture(e.pointerId); } catch {} }
    const others = [...box.children].filter(c => c !== it), next = others.find(c => { const r = c.getBoundingClientRect(); return at(e) < (vertical ? r.top + r.height / 2 : r.left + r.width / 2); });
    if ((next || null) !== it.nextElementSibling) box.insertBefore(it, next || null);
    const r = box.getBoundingClientRect(), lo = vertical ? r.top : r.left, hi = vertical ? r.bottom : r.right, step = at(e) < lo + 30 ? -10 : at(e) > hi - 30 ? 10 : 0;
    if (step) vertical ? box.scrollTop += step : box.scrollLeft += step;
  });
  const end = () => { if (it && moved) { it.classList.remove('drag'); box.dataset.moved = 1; setTimeout(() => delete box.dataset.moved); done([...box.children].map(c => c.dataset.id)); } it = null; };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
}
const reorder = ids => { state.songs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); save(); drawSongs(); drawSort(); };
function drawSort() {
  $('sortList').innerHTML = state.songs.map((s, i, a) => `<li data-id="${s.id}"><span>${i + 1}. ${esc(nameOf(s))}</span><button data-d="-1" aria-label="往上移"${i ? '' : ' disabled'}>▲</button><button data-d="1" aria-label="往下移"${i < a.length - 1 ? '' : ' disabled'}>▼</button><button class="grip" aria-label="拖動調整順序"><i></i></button></li>`).join('');
}
sortable($('songs'), e => e.pointerType === 'mouse' ? e.target.closest('button') : null, false, reorder);
sortable($('sortList'), e => e.target.closest('.grip')?.parentElement, true, reorder);
$('sortOpen').onclick = () => { drawSort(); $('sortDlg').showModal(); };
$('sortList').onclick = e => {
  const d = +e.target.dataset.d; if (!d) return;
  const id = e.target.parentElement.dataset.id, a = state.songs, i = a.findIndex(s => s.id === id); [a[i], a[i + d]] = [a[i + d], a[i]];
  save(); drawSongs(); drawSort(); $('sortList').querySelector(`[data-id="${id}"] [data-d="${d}"]`)?.focus();
};
$('del').onclick = () => {
  const i = state.songs.indexOf(cur()), s = cur(); state.songs.splice(i, 1); if (!state.songs.length) state.songs.push(newSong());
  state.cur = state.songs[Math.min(i, state.songs.length - 1)].id; redraw(true); toast(`已刪除「${nameOf(s)}」`, true); gone = {s, i};
};
$('undo').onclick = () => { if (gone?.back) { const i = state.songs.findIndex(s => s.id === gone.back.id); if (i >= 0) state.songs[i] = gone.back; gone = null; redraw(true); }
  else if (gone) { state.songs.splice(gone.i, 0, gone.s); state.cur = gone.s.id; gone = null; redraw(true); } $('toast').hidden = true; };

let target;
function editRuby(li, ti) {
  const toks = li === 't' ? headOf(cur()) : cur().lines[li].ja; target = toks[ti];
  $('rubyBase').textContent = target.t; $('rubyIn').value = target.r; $('rubyDlg').returnValue = ''; $('rubyDlg').showModal(); $('rubyIn').select();
}
function editZh(li) { target = cur().lines[li]; $('zhBase').textContent = plain(target.ja); $('zhIn').value = target.zh; $('zhDlg').returnValue = ''; $('zhDlg').showModal(); }
$('rubyDlg').onclose = e => { const v = e.target.returnValue; if (v === 'ok') { target.r = $('rubyIn').value.trim(); delete target.off; } else if (v === 'clear') { target.r = ''; target.off = true; } else return; redraw(); };
$('zhDlg').onclose = e => { if (e.target.returnValue === 'ok') { target.zh = $('zhIn').value.trim(); redraw(); } };
const open = e => { const z = e.target.closest('[data-zh]'), k = e.target.closest('[data-ti]'); if (z) editZh(+z.dataset.zh); else if (k) editRuby(k.dataset.li === 't' ? 't' : +k.dataset.li, +k.dataset.ti); };
$('preview').onclick = open;
$('lines').onclick = e => { const a = e.target.closest('[data-again]'); if (a) generate([cur().lines[+a.dataset.again]]); else open(e); };
$('preview').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } };
$('lines').oninput = e => {
  const d = e.target.dataset, s = cur();
  if (d.star) { s.lines[d.star].star = e.target.checked; drawPreview(); save(); }
  else if (d.line) { s.lines[d.line].zh = e.target.value; drawPreview(); save(); }
};

/* ---------- 存檔 ---------- */
const bridge = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;
async function saveFile(name, data, type) {
  if (bridge) { const d = await bridge; if (!d) throw Error('這個畫面不能下載檔案'); return d.save({filename: name, data: new Blob([data], {type})}); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type})); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
const safe = s => s.replace(/\.pdf\s*$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || '歌詞';
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(v => String(v).padStart(2, '0')).join('-'); };
$('exportOpen').onclick = () => {
  $('pick').innerHTML = state.songs.map(s => `<label><input type="checkbox" value="${s.id}"${s.lines.length ? ' checked' : ' disabled'}>${esc(nameOf(s))}${s.lines.length ? '' : '（還沒有歌詞）'}</label>`).join('');
  named.clear(); drawNames(); $('exportOut').textContent = ''; $('exportDlg').showModal();
};
// 檔名：合併時一個欄位，一首一個時每首各一個；使用者改過的名稱會記住
const named = new Map();
const picked = () => state.songs.filter(s => $('pick').querySelector(`[value="${s.id}"]`)?.checked);
function exportGroups() {
  const songs = picked(), one = document.querySelector('[name=mode]:checked').value === 'one';
  return (one ? (songs.length ? [songs] : []) : songs.map(s => [s])).map(g => {
    const key = one ? 'all' : g[0].id; return {songs: g, key, name: named.get(key) ?? safe(g.length > 1 ? `歌詞對照 ${today()}` : nameOf(g[0]))};
  });
}
function drawNames() {
  $('names').innerHTML = exportGroups().map(g => `<label><input class="field" type="text" data-key="${g.key}" maxlength="80" autocomplete="off" value="${esc(g.name)}" aria-label="檔案名稱">.pdf</label>`).join('') || '<p class="note">先勾選要輸出的歌。</p>';
}
$('names').oninput = e => { named.set(e.target.dataset.key, e.target.value); $('exportOut').textContent = ''; };
$('pick').onchange = () => { $('exportOut').textContent = ''; drawNames(); };
document.querySelectorAll('[name=mode]').forEach(r => r.onchange = () => { $('exportOut').textContent = ''; drawNames(); });
$('exportGo').onclick = async () => {
  const out = $('exportOut'), groups = exportGroups();
  if (!groups.length) { out.textContent = '請先勾選至少一首歌。'; return; }
  if (!ready) { out.textContent = '字型還在載入，請稍等一下再按。'; return; }
  $('exportGo').disabled = true; out.textContent = '正在製作 PDF'; await new Promise(r => setTimeout(r, 30));
  try {
    const used = {}, files = [];
    for (const g of groups) {
      let name = safe(g.name); used[name] = (used[name] || 0) + 1; if (used[name] > 1) name += ` ${used[name]}`;
      files.push({name: name + '.pdf', data: await makePdf(g.songs)});
    }
    out.textContent = '';
    files.forEach(f => {
      const d = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button');
      d.className = 'out'; t.textContent = f.name; b.className = 'quiet'; b.textContent = '下載'; d.append(t, b); out.append(d);
      f.go = async () => { try { await saveFile(f.name, f.data, 'application/pdf'); b.textContent = '再下載一次'; } catch { b.textContent = '沒有下載，再試一次'; } }; b.onclick = f.go;
    });
    if (files.length === 1) files[0].go();
  } catch (err) { console.error(err); out.textContent = 'PDF 沒有做成功，歌詞都還在。請再按一次；還是不行就截圖給 Claude。'; }
  $('exportGo').disabled = false;
};
$('backupOpen').onclick = () => { $('bkMsg').textContent = ''; $('backupDlg').showModal(); };
$('bkOut').onclick = async () => { try { await saveFile(`歌詞備份 ${today()}.json`, JSON.stringify({app: KEY, v: 2, songs: state.songs}, null, 1), 'application/json'); $('bkMsg').textContent = `已匯出 ${state.songs.length} 首歌。`; } catch { $('bkMsg').textContent = '沒有匯出，請再按一次。'; } };
$('bkIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (d.app !== KEY || !Array.isArray(d.songs)) throw 0;
    let added = 0, updated = 0;
    d.songs.map(s => clean(s, d.v)).forEach(s => { const i = state.songs.findIndex(o => o.id === s.id); if (i < 0) { state.songs.push(s); added++; } else { state.songs[i] = s; updated++; } });
    redraw(true); $('bkMsg').textContent = `匯入完成：新增 ${added} 首，更新 ${updated} 首。`;
  } catch { $('bkMsg').textContent = '這不是本工具的備份檔，請選「歌詞備份」開頭的檔案。'; }
};

/* ---------- 啟動 ---------- */
async function loadFonts() {
  const files = {jp: 'jp-500', bold: 'jp-700', tc: 'tc-500'}, total = 13395328; let got = 0;
  await Promise.all(Object.entries(files).map(async ([k, f]) => {
    const r = await fetch(`fonts/${f}.ttf`); if (!r.ok) throw Error(f);
    const parts = [], rd = r.body.getReader();
    for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; if ($('pct')) $('pct').textContent = Math.min(99, Math.round(got / total * 100)); }
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    FONTS[k] = {bytes, kit: fontkit.create(bytes)};
  }));
  await Promise.all(['500 16px "Lyric JP"', '700 16px "Lyric JP"', '500 16px "Lyric TC"'].map(f => document.fonts.load(f, 'あ中')));
  ready = true; drawPreview();
}
function start(d) {
  load(d?.state); setView(d?.view || (innerWidth < 861 ? 'input' : 'preview')); redraw(true);
  loadFonts().catch(() => { $('preview').innerHTML = '<p id="loading">字型沒有載入成功。請確認網路後重新整理，歌詞都還在。</p>'; });
}
window.claude?.hot?.snapshot(() => ({state, view}));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
}
