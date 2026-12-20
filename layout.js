// 版面計算：預覽和 PDF 共用同一份結果，所以兩者會一致。單位是 pt，A4 直式。
const PAGE = {w: 595.28, h: 841.89, mx: 35, top: 44, bottom: 36, gap: 18};
const SIZE = {
  title: {name: '歌名', def: 28, min: 14, max: 40},
  ja: {name: '日文', def: 18, min: 9, max: 28},
  ruby: {name: '注音', def: 11, min: 4, max: 16},
  zh: {name: '中文', def: 17, min: 9, max: 28},
  lead: {name: '行距', def: 100, min: 85, max: 300, step: 1, unit: '%'}, // 100% 時，預設字體的六句三段剛好放進一頁
};
const FONTS = {}; // jp, bold, tc：字型檔資料與量字寬工具

// 把文字切成漢字與非漢字；漢字後面可用 [讀音] 標示
function tokenize(raw) {
  const out = []; const re = /([\p{Script=Han}々〆ヶ]+)(?:\[([^\]]*)\])?|[^\p{Script=Han}々〆ヶ]+/gu;
  for (const m of raw.matchAll(re)) out.push(m[1] ? {t: m[1], r: m[2] || ''} : {t: m[0]});
  return out;
}
const plain = tokens => tokens.map(k => k.t).join('');
// 標題列：歌名＋歌手，兩者的漢字都可以有注音
const headOf = song => [...song.title, ...(song.title.length && song.singer.length ? [{t: '　'}] : []), ...song.singer];
// 哪些句子要標＊：手動設定優先，其次是貼上時自己寫的＊，再來是重複出現的句子
function starsOf(song) {
  const key = l => plain(l.ja).replace(/\s+/g, ''), n = new Map();
  song.lines.forEach(l => n.set(key(l), (n.get(key(l)) || 0) + 1));
  return song.lines.map(l => l.star ?? (l.mark || n.get(key(l)) > 1));
}

// 找不到字時換另一套字型，避免變成空格
function fontFor(ch, prefer) {
  const cp = ch.codePointAt(0), order = {jp: ['jp', 'tc'], bold: ['bold', 'tc'], tc: ['tc', 'jp']}[prefer];
  return order.find(f => FONTS[f].kit.hasGlyphForCodePoint(cp)) || null;
}
function charWidth(ch, size, prefer) {
  const name = fontFor(ch, prefer) || prefer, kit = FONTS[name].kit, key = name + ch;
  const c = FONTS.cache ||= new Map();
  if (!c.has(key)) c.set(key, kit.glyphForCodePoint(ch.codePointAt(0)).advanceWidth / kit.unitsPerEm);
  return c.get(key) * size;
}
const textWidth = (s, size, prefer) => [...s].reduce((w, ch) => w + charWidth(ch, size, prefer), 0);

// 排一行有注音的文字。回傳每一列的項目與寬度。
function setRuby(tokens, size, ruby, font, maxW) {
  const rows = []; let row, x, rubyEnd;
  const open = () => { row = {items: [], w: 0}; rows.push(row); x = 0; rubyEnd = -ruby; };
  open();
  tokens.forEach((k, ti) => {
    const parts = k.r === undefined ? [...k.t] : [k.t];
    for (const part of parts) {
      const w = textWidth(part, size, font), rw = k.r ? textWidth(k.r, ruby, 'jp') : 0;
      if (x > 0 && x + w > maxW + .5) { open(); if (part.trim() === '') continue; }
      // 相鄰注音會重疊時，把這個字往右推
      let rx = x + (w - rw) / 2;
      const least = rubyEnd + ruby * .15;
      if (k.r && rx < least) { x += least - rx; rx = least; }
      const last = row.items.at(-1);
      if (k.r === undefined && last && last.ti === ti && Math.abs(last.x + last.w - x) < .01) { last.t += part; last.w += w; }
      else row.items.push({t: part, x, w, ti, r: k.r, rx, rw});
      if (k.r) rubyEnd = rx + rw;
      x += w; row.w = x;
    }
  });
  return rows;
}
function setPlain(text, size, font, maxW) {
  return setRuby([{t: text}], size, 1, font, maxW);
}

function layoutSong(song, sizes = song.sizes) {
  const inner = PAGE.w - PAGE.mx * 2, pages = [[]];
  let y = PAGE.top, wrapped = 0;
  const lead = sizes.lead / 100, base100 = sizes.ja * 1.2 + sizes.ruby * 1.15;
  const pitch = base100 * lead, zhPitch = sizes.zh * 1.35 * lead, first = Math.min(pitch, base100);

  const tr = sizes.title * .46, trows = setRuby(headOf(song), sizes.title, tr, 'bold', inner);
  trows.forEach(r => { y += tr * 1.2 + sizes.title; pages[0].push({kind: 'title', y, size: sizes.title, ruby: tr, x0: PAGE.mx, row: r}); y += sizes.title * .2; });
  y += sizes.title * .55;

  const full = song.lines.map(l => [setRuby(l.ja, sizes.ja, sizes.ruby, 'jp', 1e6)[0].w, textWidth(l.zh, sizes.zh, 'tc')]);
  const ja = Math.max(0, ...full.map(f => f[0])), zh = Math.max(0, ...full.map(f => f[1]));
  const room = inner - PAGE.gap;
  const jaW = Math.max(Math.min(room * .5, room - zh), Math.min(ja, room - Math.min(zh, room * .42)));
  const zhX = PAGE.mx + jaW + PAGE.gap, zhW = room - jaW;

  const stars = starsOf(song);
  song.lines.forEach((l, li) => {
    if (li && song.breaks.includes(li)) y += pitch * .7;
    const a = setRuby(l.ja, sizes.ja, sizes.ruby, 'jp', jaW), b = setPlain(l.zh, sizes.zh, 'tc', zhW);
    if (a.length > 1 || b.length > 1) wrapped++;
    const h = Math.max(a.length * pitch, pitch + (b.length - 1) * zhPitch);
    if (y + h - (pitch - first) > PAGE.h - PAGE.bottom && pages.at(-1).length) { pages.push([]); y = PAGE.top; }
    const base = y + first - sizes.ja * .2;
    a.forEach((r, i) => pages.at(-1).push({kind: 'ja', li, y: base + i * pitch, size: sizes.ja, ruby: sizes.ruby, x0: PAGE.mx, row: r, star: stars[li] && i === 0}));
    b.forEach((r, i) => pages.at(-1).push({kind: 'zh', li, y: base + i * zhPitch, size: sizes.zh, x0: zhX, row: r}));
    y += h;
  });
  return {pages, wrapped};
}

// 自動收成一頁。song.sizes 是使用者想要的大小，這裡算出實際採用的大小，不會改掉原本的設定。
// 做法：每一項都和「舒適比例」（預設值）相比，從超出最多的開始往下收，直到放得下；
// 已經合適的項目不動，所以日文、中文和行距會保持協調。
function comfortSizes(song) {
  const want = song.sizes, names = ['ja', 'zh', 'lead']; // 只自動調整這三項；注音和歌名維持使用者設定
  const at = c => ({...want, ...Object.fromEntries(names.map(n => {
    const v = SIZE[n], step = v.step || .5;
    return [n, Math.max(n === 'lead' ? Math.min(want.lead, 88) : v.min, Math.min(want[n], Math.floor(v.def * c / step + 1e-6) * step))];
  }))});
  const fits = (c, wrapOk) => { const l = layoutSong(song, at(c)); return l.pages.length === 1 && (wrapOk || !l.wrapped); };
  const largest = (lo, hi, wrapOk) => {
    if (fits(hi, wrapOk)) return hi; if (!fits(lo, wrapOk)) return null;
    for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; fits(m, wrapOk) ? lo = m : hi = m; }
    return lo;
  };
  const hi = Math.max(1, ...names.map(n => want[n] / SIZE[n].def)) + .01;
  // 先找不換行的大小；如果只因為某一句特別長就得縮很多，改成讓那一句換行
  const c = largest(.7, hi, false) ?? largest(.45, hi, true);
  return c === null ? at(.7) : at(c);
}
// 自動填滿一頁：以日文最大為優先。從最大的日文開始試，中文和行距配合它讓出空間；
// 日文定案後，中文盡量放大（不超過日文），最後剩餘的高度交給行距。
const AUTO = {lead: 88, zh: .72, noWrap: 13, wrapMax: 18}; // 行距下限 %、中文至少是日文的幾倍、低於幾級才准換行、換行時日文上限
function fillSizes(song) {
  if (!song.lines.length) return null;
  const auto = song.leadAuto !== false, lead0 = auto ? AUTO.lead : song.sizes.lead;
  const fits = (s, wrapOk) => { const l = layoutSong(song, s); return l.pages.length === 1 && (wrapOk || !l.wrapped); };
  const search = (from, to, wrapOk) => {
    for (let ja = from; ja >= to; ja -= .5) {
      const s = {...song.sizes, ja, lead: lead0}, lo = Math.max(SIZE.zh.min, Math.ceil(ja * AUTO.zh * 2) / 2);
      if (!fits({...s, zh: lo}, wrapOk)) continue;
      let zh = Math.max(lo, Math.floor(ja * .95 * 2) / 2);
      while (zh > lo && !fits({...s, zh}, wrapOk)) zh -= .5;
      return {...s, zh};
    }
    return null;
  };
  let wrapOk = false, best = search(SIZE.ja.max, AUTO.noWrap, false);
  if (!best) { wrapOk = true; best = search(AUTO.wrapMax, SIZE.ja.min, true); }
  if (!best || !auto) return best;
  let lo = best.lead, hi = SIZE.lead.max;
  while (hi > lo) { const m = Math.ceil((lo + hi) / 2); if (fits({...best, lead: m}, wrapOk)) lo = m; else hi = m - 1; }
  return {...best, lead: lo};
}
function pageLayout(song) { const sizes = (song.fill !== false && fillSizes(song)) || comfortSizes(song); return {sizes, ...layoutSong(song, sizes)}; }

// 產生 PDF
// ＊放在左邊界，歌詞的起點仍然對齊
const starAt = it => ({size: it.size * .8, x: it.x0 - it.size * .8 - 1});
async function makePdf(songs) {
  const {PDFDocument} = PDFLib, doc = await PDFDocument.create();
  doc.registerFontkit(fontkit); doc.setTitle(songs.map(s => plain(s.title)).join('、') || '歌詞對照');
  const pdf = {};
  const font = async n => pdf[n] ||= await doc.embedFont(FONTS[n].bytes, {subset: true, features: {kern: false, liga: false}});
  const draw = async (page, s, x, y, size, prefer) => {
    let run = '', name = null, rx = x;
    const flush = async () => { if (run.trim()) page.drawText(run, {x: rx, y: PAGE.h - y, size, font: await font(name)}); run = ''; };
    for (const ch of s) {
      const f = fontFor(ch, prefer), w = charWidth(ch, size, prefer);
      if (f !== name) { await flush(); name = f; rx = x; }
      if (f) run += ch;
      x += w;
    }
    if (name) await flush();
  };
  for (const s of songs) for (const items of pageLayout(s).pages) {
    const page = doc.addPage([PAGE.w, PAGE.h]);
    for (const it of items) {
     if (it.star) await draw(page, '＊', starAt(it).x, it.y, starAt(it).size, 'jp');
     for (const k of it.row.items) {
      const main = {title: 'bold', ja: 'jp', zh: 'tc'}[it.kind];
      await draw(page, k.t, it.x0 + k.x, it.y, it.size, main);
      if (k.r) await draw(page, k.r, it.x0 + k.rx, it.y - it.size * .98, it.ruby, it.kind === 'title' ? 'bold' : 'jp');
     }
    }
  }
  return doc.save();
}
