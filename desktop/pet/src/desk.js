'use strict';
(() => {
  const log = document.getElementById('log');
  const form = document.getElementById('form');
  const input = document.getElementById('input');
  const send = document.getElementById('send');
  // 底色跟著熊寶系統的時間區段（台灣時間）
  function tod() {
    const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', hour12: false }).format(new Date())) % 24;
    document.body.dataset.tod = h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night';
  }
  tod();
  setInterval(tod, 60000);

  function bubble(who) {
    const d = document.createElement('div');
    d.className = 'msg ' + who;
    log.appendChild(d);
    while (log.children.length > 40) log.firstChild.remove();
    return d;
  }
  const scroll = () => { log.scrollTop = log.scrollHeight; };
  function add(text, who) {
    const d = bubble(who);
    d.textContent = text;
    scroll();
    return d;
  }

  // 下載：跳出另存新檔（預設放在「下載」資料夾）；TXT 用 UTF-8（含 BOM）與 Windows 換行，和熊熊綜合系統的批次生圖一樣
  async function saveFile(btn, name, data) {
    const label = btn.textContent;
    btn.disabled = true;
    try {
      const where = await window.desk.save(String(name).replace(/[\\/:*?"<>|]+/g, '_'), data);
      if (where) { btn.textContent = '✅ 已儲存'; setTimeout(() => { btn.textContent = label; }, 3000); }
    } catch (_) { btn.textContent = '⚠️ 儲存失敗'; setTimeout(() => { btn.textContent = label; }, 3000); }
    btn.disabled = false;
  }
  const txtData = content => '\uFEFF' + String(content).replace(/^\uFEFF/, '').replace(/\r?\n/g, '\r\n');

  // ---------- 表格（分海、潮汐）：資料置中、依種類分底色；點表格存成圖片 ----------
  const TINT = {
    '緩慢分海': ['#e6efff', '#2563eb'], '緩慢合海': ['#fde8ea', '#e11d2e'],
    '滿潮': ['#f8c6ca', '#b71c1c'], '乾潮': ['#c4dbf5', '#0d47a1'],
    '安全通行': ['#e7f6ec', '#1b7a3d'], '日出／日沒': ['#fff6dc', '#9a6700'],
    '池西岩瀑建議觀賞': ['#fff3c4', '#8a6400']
  };
  const HEAD_BG = '#f6e7cf', GROUP_BG = '#efdcbc', LABEL_BG = '#fbf3e4', LINE = '#e2cba6', INK = '#000000';
  // 每一格的底色與字色：潮汐表依欄（滿潮、乾潮），分海表依列（項目名稱）
  const tintOf = label => TINT[String(label).replace(/^\d{2}\/\d{2}\s*/, '')];
  // 天氣日期區段：
  //   降雨機率 0～100% 每 10% 一色（100% 另一色），越高藍色越深，0～9% 也有淡藍
  //   氣溫、體感溫度同一套：-5～45 度每 5 度一色（-5 以下、45 以上各一色）
  //     格子由左（最低溫的顏色）漸變到右（最高溫的顏色）；只有一個溫度就整格一色
  //     越冷紫藍越深、20～25 淡黃、越熱橘紅越深；和降雨機率的藍色分開
  const RAIN_BG = ['#eef6ff', '#dcecff', '#cae2ff', '#b6d6ff', '#a0c8fd', '#89b9f9', '#71a7f1', '#5a94e6', '#4381d8', '#2e6cc8', '#1d55a8'];
  const TEMP_BG = [[-Infinity, '#3f259e'], [-5, '#5a3fc4'], [0, '#7458da'], [5, '#9078e8'], [10, '#ad9cf5'], [15, '#cfc4fb'], [20, '#fdf3c4'], [25, '#fdd89a'], [30, '#fcb871'], [35, '#f8924f'], [40, '#ec5a48'], [45, '#c21f1f']];
  // 「顏色A|顏色B」＝由左A漸變到右B
  const cssBg = bg => String(bg).includes('|') ? `linear-gradient(90deg, ${bg.split('|')[0]}, ${bg.split('|')[1]})` : bg;
  function wxTint(label, v) {
    if (label === '降雨機率') {
      const n = parseInt(v, 10);
      if (Number.isNaN(n)) return null;
      const k = Math.max(0, Math.min(10, Math.floor(n / 10)));
      return [RAIN_BG[k], k >= 7 ? '#ffffff' : INK];
    }
    if (label === '氣溫' || label === '體感溫度') {
      const ns = String(v).match(/-?\d+/g);
      if (!ns) return null;
      const colorOf = t => { let bg = TEMP_BG[0][1]; for (const [lo, color] of TEMP_BG) if (t >= lo) bg = color; return bg; };
      const dark = t => t < 5 || t >= 40;
      const lo = Math.min(...ns.map(Number)), hi = Math.max(...ns.map(Number));
      const a = colorOf(lo), z = colorOf(hi);
      // 兩邊都是深色才用白字
      return [a === z ? a : `${a}|${z}`, dark(lo) && dark(hi) ? '#ffffff' : INK];
    }
    return null;
  }
  // 合併左欄的表格（例如查主祀：同一區域合併）：每一組一種底色，左欄較深
  const AREA_BG = [['#e2edfa', '#c3d8f2'], ['#e4f3e1', '#c9e6c3'], ['#fdeedd', '#f6d6b2'], ['#f1e4f5', '#dfc6e8'],
    ['#dff3f2', '#b9e2df'], ['#fff3c4', '#f5df8f'], ['#fde4e4', '#f5c4c4'], ['#ececec', '#d6d6d6']];
  const isMerged = b => !!(b && b.merge) || ((b && b.head) || [])[1] === '潮別';
  function cellTint(head, row, c, place = -1, b = null, ri = -1) {
    // 熊寶系統指定每一格的底色、字色（例如航班：依航空公司分色、狀態字色）
    if (b && Array.isArray(b.styles) && ri >= 0 && b.styles[ri] && b.styles[ri][c]) return b.styles[ri][c];
    if (b && b.merge) { const [bg, deep] = AREA_BG[Math.max(place, 0) % AREA_BG.length]; return c === 0 ? [deep, INK] : [bg, INK]; }
    // 日期區段潮汐（橫向）：地點、潮別兩欄是項目欄，底色依潮別（滿潮、乾潮、池西岩瀑建議觀賞）
    // 每個地點一種底色（地點、潮別欄較深）；滿潮、乾潮用字色區分
    if (head[1] === '潮別') {
      const [bg, deep] = PLACE_BG[row[0]] || ['#ffffff', LABEL_BG];
      if (c < 2) return [deep, INK];
      return [bg, (PLACE_FG[row[1]] || (TINT[row[0] + row[1]] || [])[1] || INK)];
    }
    if (c > 0 && head[0] === '項目') { const w = wxTint(row[0], row[c]); if (w) return w; }
    if (c === 0) return [LABEL_BG, INK];
    const byCol = TINT[head[c]];
    if (byCol && head.includes('地點')) return byCol;
    return TINT[row[0]] || ['#ffffff', INK];
  }
  // 日期區段潮汐（有「潮別」欄）：連續同一個地點合併；回傳每列第一格要跨幾列（0 表示併到上一列）
  function mergeRuns(b) {
    const rows = b.rows || [], out = rows.map(() => 1);
    if (!isMerged(b)) return out;
    for (let i = 0; i < rows.length;) {
      let j = i + 1;
      while (j < rows.length && Array.isArray(rows[j]) && Array.isArray(rows[i]) && rows[j][0] === rows[i][0]) j++;
      out[i] = j - i; for (let k = i + 1; k < j; k++) out[k] = 0;
      i = j;
    }
    return out;
  }
  const SEP_LINE = '#9c7b53';
  // 日期區段潮汐：每個地點一種底色 [資料格, 地點與潮別欄]
  const PLACE_BG = {
    '奎壁山': ['#e4f3e1', '#c9e6c3'], '馬公': ['#e2edfa', '#c3d8f2'], '西嶼': ['#f1e4f5', '#dfc6e8'],
    '白沙': ['#fdeedd', '#f6d6b2'], '七美': ['#dff3f2', '#b9e2df'], '池西岩瀑': ['#fff3c4', '#f5df8f']
  };
  const PLACE_FG = { '滿潮': '#c62828', '乾潮': '#1565c0', '池西岩瀑\n建議觀賞時間': '#8a6400' };
  // 潮汐時間、潮高（例如 14:41　130cm）：時間靠左、潮高靠右對齊
  const TIDE_RE = /^(\d{1,2}:\d{2})\u3000(\S+)$/;
  // 每一列屬於第幾個地點（從 0 起），沒有合併時為 -1
  function placeIndex(runs) { let k = -1; return runs.map(n => (n > 0 ? ++k : k)); }
  function tableEl(b, title) {
    const t = document.createElement('table');
    t.className = 'b-table';
    t.title = ''; t.style.cursor = 'default'; t.style.outline = 'none';
    const tr = (cells, isHead, row, merge, place = -1, ri = -1) => {
      const r = document.createElement('tr');
      if (merge > 0 && place > 0) r.className = 'sep';
      cells.forEach((v, i) => {
        // 同一個地點的滿潮、乾潮合併成一格地點
        if (i === 0 && merge === 0) return;
        const c = document.createElement(isHead || i === 0 ? 'th' : 'td');
        if (i === 0 && merge > 1) c.rowSpan = merge;
        const ls = String(v ?? '').split('\n');
        if (!isHead && i > 0 && ls.some(l => TIDE_RE.test(l))) {
          ls.forEach(l => {
            const m = l.match(TIDE_RE), line = document.createElement('div');
            if (m) {
              const a = document.createElement('span'); a.className = 'tt'; a.textContent = m[1];
              const z = document.createElement('span'); z.className = 'th'; z.textContent = m[2];
              line.append(a, z);
            } else line.textContent = l;
            c.appendChild(line);
          });
        } else c.textContent = v;
        if (!isHead) { const [bg, fg] = cellTint(b.head || [], row, i, place, b, ri); c.style.background = cssBg(bg); c.style.color = fg; }
        // 有連結的格子（查機位：有位→訂位、已滿→候補）：點一下用瀏覽器開，不複製圖片
        const link = !isHead && b.links && b.links[ri] && b.links[ri][i];
        if (link) {
          c.style.cursor = 'pointer'; c.style.textDecoration = 'underline'; c.title = '點一下開啟';
          c.addEventListener('click', e => { e.stopPropagation(); window.open(link); });
        }
        r.appendChild(c);
      });
      return r;
    };
    if (Array.isArray(b.head)) t.appendChild(tr(b.head, true));
    const span = Math.max((b.head || []).length - 1, 1);
    const spanRow = (label, value) => {
      const r = document.createElement('tr');
      const th = document.createElement('th'); th.textContent = label;
      const td = document.createElement('td'); td.textContent = value; td.colSpan = span;
      const [bg, fg] = tintOf(label) || ['#ffffff', INK];
      td.style.background = bg; td.style.color = fg;
      r.append(th, td); return r;
    };
    // 每一列：一般資料、日期分組列（整列）、跨整列的資料（池西岩瀑、尚無資訊）
    const runs = mergeRuns(b), merged = isMerged(b), places = merged ? placeIndex(runs) : runs.map(() => -1);
    (b.rows || []).forEach((row, ri) => {
      if (row && row.group) {
        const r = document.createElement('tr');
        const th = document.createElement('th'); th.textContent = row.group; th.colSpan = span + 1; th.className = 'grp';
        if (row.color) { th.style.background = row.color[0]; th.style.color = row.color[1]; th.style.textAlign = 'left'; }
        r.appendChild(th); t.appendChild(r);
      } else if (row && row.span) t.appendChild(spanRow(...row.span));
      else t.appendChild(tr(row, false, row, runs[ri], places[ri], ri));
    });
    // 表格下方跨整列的資料
    (b.foot || []).forEach(([label, value]) => t.appendChild(spanRow(label, value)));
    // 點表格不複製：複製圖片、發表用文字一律用回覆下方的兩個按鈕
    const hint = document.createElement('div');
    hint.className = 'b-hint';
    return [t, hint];
  }
  // 把表格畫成圖片（2 倍解析度），標題在上方
  function tableCanvas(b, title) {
    const S = 2, FONT = '"Microsoft JhengHei", "微軟正黑體", "PingFang TC", sans-serif';
    const head = b.head || [];
    // 全部列：一般資料（陣列）、日期分組列 {group}、跨整列資料 {span}；表格下方的 foot 也是跨整列
    const body = [...(b.rows || []), ...(b.foot || []).map(f => ({ span: f }))];
    const plain = body.filter(Array.isArray);
    const all = [head, ...plain];
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    const fontOf = bold => `${bold ? 'bold ' : ''}${15 * S}px ${FONT}`;
    const LH = 22 * S, PADX = 14 * S, PADY = 8 * S, M = 16 * S, TITLE = 26 * S;
    const lines = v => String(v ?? '').split('\n');
    const textW = (v, bold) => { ctx.font = fontOf(bold); return Math.max(...lines(v).map(l => ctx.measureText(l).width)); };
    const cols = head.length || Math.max(...plain.map(r => r.length));
    const widths = Array.from({ length: cols }, (_, c) => Math.max(...all.map((r, ri) => textW(r[c], ri === 0 || c === 0))) + PADX * 2);
    for (const r of body) {
      if (r.span) {
        const [label, value] = r.span;
        widths[0] = Math.max(widths[0], textW(label, true) + PADX * 2);
        const need = textW(value, false) + PADX * 2, have = widths.slice(1).reduce((a, w) => a + w, 0);
        if (need > have && cols > 1) widths[cols - 1] += need - have;
      } else if (r.group) {
        const need = textW(r.group, true) + PADX * 2, have = widths.reduce((a, w) => a + w, 0);
        if (need > have) widths[cols - 1] += need - have;
      }
    }
    // 潮汐對齊用的固定寬度：最寬的時間＋間隔＋最寬的潮高
    ctx.font = fontOf(false);
    let tw = 0, hw = 0;
    for (const r of plain) r.slice(1).forEach(v => lines(v).forEach(l => { const m = l.match(TIDE_RE); if (m) { tw = Math.max(tw, ctx.measureText(m[1]).width); hw = Math.max(hw, ctx.measureText(m[2]).width); } }));
    const TIDE_W = tw ? tw + 14 * S + hw : 0;
    if (TIDE_W) for (let c = 1; c < cols; c++) if (plain.some(r => lines(r[c]).some(l => TIDE_RE.test(l)))) widths[c] = Math.max(widths[c], TIDE_W + PADX * 2);
    const W = widths.reduce((a, w) => a + w, 0);
    const hOf = r => (r.group ? 1 : r.span ? Math.max(lines(r.span[0]).length, lines(r.span[1]).length) : Math.max(...r.map(v => lines(v).length))) * LH + PADY * 2;
    const headH = Math.max(...head.map(v => lines(v).length), 1) * LH + PADY * 2;
    const H = (head.length ? headH : 0) + body.reduce((a, r) => a + hOf(r), 0);
    cv.width = W + M * 2; cv.height = H + M * 2 + TITLE + 8 * S;
    ctx.fillStyle = '#fffaf2'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = INK; ctx.font = `bold ${19 * S}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillText(title, M, M + TITLE / 2);
    let y = M + TITLE + 8 * S;
    const cell = (text, x, w, h, bg, fg, bold) => {
      if (String(bg).includes('|')) { const [l, r] = bg.split('|'), g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, l); g.addColorStop(1, r); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); }
      else { ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); }
      ctx.strokeStyle = LINE; ctx.lineWidth = S; ctx.strokeRect(x + S / 2, y + S / 2, w - S, h - S);
      const ls = lines(text);
      ctx.fillStyle = fg; ctx.font = fontOf(bold);
      ls.forEach((l, li) => {
        const ty = y + h / 2 + (li - (ls.length - 1) / 2) * LH, m = bold ? null : l.match(TIDE_RE);
        // 潮汐：時間靠左、潮高靠右，整欄對齊
        if (m) {
          ctx.textAlign = 'left'; ctx.fillText(m[1], x + w / 2 - TIDE_W / 2, ty);
          ctx.textAlign = 'right'; ctx.fillText(m[2], x + w / 2 + TIDE_W / 2, ty);
        } else { ctx.textAlign = 'center'; ctx.fillText(l, x + w / 2, ty); }
      });
    };
    if (head.length) {
      let x = M;
      head.forEach((v, c) => { cell(v, x, widths[c], headH, HEAD_BG, INK, true); x += widths[c]; });
      y += headH;
    }
    const runs = mergeRuns(b), heights = body.map(hOf), merged = isMerged(b), places = placeIndex(runs);
    for (const [ri, r] of body.entries()) {
      const h = heights[ri];
      if (r.group) cell(r.group, M, W, h, (r.color || [GROUP_BG])[0], (r.color || [0, INK])[1], true);
      else if (r.span) {
        cell(r.span[0], M, widths[0], h, LABEL_BG, INK, true);
        cell(r.span[1], M + widths[0], W - widths[0], h, ...(tintOf(r.span[0]) || ['#ffffff', INK]), false);
      } else {
        let x = M;
        for (let c = 0; c < cols; c++) {
          const run = c === 0 && ri < runs.length ? runs[ri] : 1;
          const tint = cellTint(head, r, c, places[ri], b, ri);
          if (run > 0) cell(r[c], x, widths[c], run > 1 ? heights.slice(ri, ri + run).reduce((a, v) => a + v, 0) : h, ...tint, c === 0);
          x += widths[c];
        }
        // 地點之間加粗分隔線
        if (merged && runs[ri] > 0 && places[ri] > 0) { ctx.fillStyle = SEP_LINE; ctx.fillRect(M, y - S, W, 3 * S); }
      }
      y += h;
    }
    return cv;
  }
  // 景點、廟宇資料框：文字＋圖片畫成一張圖片，複製到剪貼簿
  function copyCard(text, img, hint) {
    const S = 2, W = 420 * S, PAD = 16 * S, LH = 24 * S, FONT = `${15 * S}px "Microsoft JhengHei", "微軟正黑體", "PingFang TC", sans-serif`;
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    ctx.font = FONT;
    // 每一行太長就自動換行
    const lines = [];
    for (const raw of String(text).split('\n')) {
      let cur = '';
      for (const ch of raw) { if (ctx.measureText(cur + ch).width > W - PAD * 2 && cur) { lines.push(cur); cur = ch; } else cur += ch; }
      lines.push(cur);
    }
    const ok = img && img.isConnected && img.complete && img.naturalWidth && img.crossOrigin === 'anonymous';
    const ih = ok ? Math.round((W - PAD * 2) * img.naturalHeight / img.naturalWidth) : 0;
    cv.width = W; cv.height = PAD * 2 + lines.length * LH + (ok ? PAD + ih : 0);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.font = FONT; ctx.fillStyle = '#000000'; ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, PAD, PAD + i * LH + 2 * S));
    if (ok) ctx.drawImage(img, PAD, PAD + lines.length * LH + PAD, W - PAD * 2, ih);
    try {
      cv.toBlob(async blob => {
        try {
          await window.desk.copyImage(new Uint8Array(await blob.arrayBuffer()));
          hint.textContent = ok ? '✅ 已複製成圖片（資料＋圖片），可直接貼上' : '✅ 已複製成圖片（圖片還沒載入，只有資料）';
        } catch (_) { hint.textContent = '⚠️ 圖片複製失敗'; }
        setTimeout(() => { hint.textContent = '📷 點資料框複製成圖片（資料＋圖片）'; }, 3000);
      }, 'image/png');
    } catch (_) { hint.textContent = '⚠️ 圖片複製失敗'; }
  }
  // 文字畫成圖片（天氣、搜尋結果等沒有表格的回覆）
  function textCanvas(title, text, img) {
    const S = 2, FONT = '"Microsoft JhengHei", "微軟正黑體", "PingFang TC", sans-serif', M = 16 * S, LH = 24 * S, MAXW = 520 * S;
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    ctx.font = `${15 * S}px ${FONT}`;
    const out = [];
    String(text || '').split('\n').forEach(l => { let cur = ''; for (const ch of l) { if (cur && ctx.measureText(cur + ch).width > MAXW) { out.push(cur); cur = ''; } cur += ch; } out.push(cur); });
    ctx.font = `bold ${19 * S}px ${FONT}`;
    const tw = title ? ctx.measureText(title).width : 0;
    ctx.font = `${15 * S}px ${FONT}`;
    const W = Math.max(tw, ...out.map(l => ctx.measureText(l).width), 240 * S) + M * 2;
    const ok = img && img.isConnected && img.complete && img.naturalWidth && img.crossOrigin === 'anonymous';
    const ih = ok ? Math.round((W - M * 2) * img.naturalHeight / img.naturalWidth) : 0;
    const TH = title ? 34 * S : 0;
    cv.width = W; cv.height = M * 2 + TH + out.length * LH + (ok ? M + ih : 0);
    ctx.fillStyle = '#fffaf2'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = INK; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    if (title) { ctx.font = `bold ${19 * S}px ${FONT}`; ctx.fillText(title, M, M + TH / 2 - 4 * S); }
    ctx.font = `${15 * S}px ${FONT}`;
    out.forEach((l, i) => ctx.fillText(l, M, M + TH + i * LH + LH / 2));
    if (ok) ctx.drawImage(img, M, M + TH + out.length * LH + M, W - M * 2, ih);
    return cv;
  }
  function stackCanvas(cvs) {
    if (cvs.length === 1) return cvs[0];
    const w = Math.max(...cvs.map(c => c.width)), h = cvs.reduce((n, c) => n + c.height, 0), c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = '#fffaf2'; g.fillRect(0, 0, w, h);
    let y = 0; cvs.forEach(x => { g.drawImage(x, 0, y); y += x.height; });
    return c;
  }
  // 每則回覆下方：「一鍵複製內容轉圖片」「輸出發表用文字」兩個按鈕（點表格、點資料框都不複製）
  function outRow(d, makeImg, text) {
    const row = document.createElement('div'); row.className = 'files';
    const b1 = document.createElement('button'); b1.type = 'button'; b1.textContent = '一鍵複製內容轉圖片';
    b1.addEventListener('click', () => {
      let cv;
      try { cv = makeImg(); } catch (_) { cv = null; }
      if (!cv) { b1.textContent = '⚠️ 圖片複製失敗'; setTimeout(() => { b1.textContent = '一鍵複製內容轉圖片'; }, 2500); return; }
      cv.toBlob(async blob => {
        try { await window.desk.copyImage(new Uint8Array(await blob.arrayBuffer())); b1.textContent = '✅ 已複製成圖片，可直接貼上'; } catch (_) { b1.textContent = '⚠️ 圖片複製失敗'; }
        setTimeout(() => { b1.textContent = '一鍵複製內容轉圖片'; }, 2500);
      }, 'image/png');
    });
    const b2 = document.createElement('button'); b2.type = 'button'; b2.textContent = '輸出發表用文字';
    b2.addEventListener('click', () => {
      window.desk.copy(text);
      b2.textContent = '✅ 已複製發表用文字';
      setTimeout(() => { b2.textContent = '輸出發表用文字'; }, 2500);
    });
    row.append(b1, b2); d.appendChild(row);
  }
  // 點表格：把表格畫成圖片直接複製到剪貼簿（不用另存）
  function saveTableImage(b, title, hint) {
    const cv = tableCanvas(b, title);
    cv.toBlob(async blob => {
      if (!blob) return;
      try {
        await window.desk.copyImage(new Uint8Array(await blob.arrayBuffer()));
        if (hint) { hint.textContent = '✅ 已複製成圖片，可直接貼上'; setTimeout(() => { hint.textContent = b.imgBtn ? '' : '📷 點表格複製成圖片'; }, 3000); }
      } catch (_) { if (hint) hint.textContent = '⚠️ 圖片複製失敗'; }
    }, 'image/png');
  }

  // 查機位：先出立榮驗證碼（來回也只輸入一次），使用者輸入後才查兩家航空公司並列表
  function ubaEl(b) {
    const box = document.createElement('div');
    box.className = 'b-uba';
    const legs = b.jobs || [];
    let i = 0, token = '';
    const res = {};
    const cap = document.createElement('div'); cap.className = 'uba-cap';
    const img = document.createElement('img'); img.alt = ''; img.hidden = true;
    const row = document.createElement('div'); row.className = 'files';
    const code = document.createElement('input');
    code.type = 'text'; code.maxLength = 6; code.inputMode = 'numeric'; code.placeholder = '輸入圖上的數字'; code.autocomplete = 'off';
    const go = document.createElement('button'); go.type = 'button'; go.textContent = '查詢';
    const again = document.createElement('button'); again.type = 'button'; again.textContent = '換一張';
    const msg = document.createElement('div'); msg.className = 'b-hint';
    row.append(code, go, again);
    box.append(cap, img, row, msg);
    const label = () => { const l = legs[i]; cap.textContent = `立榮驗證碼・${l.label}・${l.n} 位`; };
    async function load() {
      token = ''; code.value = ''; go.disabled = true; img.hidden = true; img.removeAttribute('src'); msg.textContent = '讀取驗證碼…';
      let r;
      try { r = await window.desk.ask('\u0001uba ' + JSON.stringify({ op: 'cap' })); } catch (_) { r = null; }
      const u = r && r.uba;
      if (!u || u.error || !u.img) { msg.textContent = (u && u.error) || '驗證碼讀取失敗，請按「換一張」'; return; }
      token = u.token; img.src = u.img; img.hidden = false; go.disabled = false; msg.textContent = '看圖輸入數字後按「查詢」'; code.focus();
    }
    async function query() {
      const v = code.value.trim();
      if (!token || !v) { msg.textContent = '請輸入圖上的數字'; return; }
      go.disabled = again.disabled = true; msg.textContent = '查詢中…';
      let r;
      try { r = await window.desk.ask('\u0001uba ' + JSON.stringify({ op: 'q', token, code: v, job: legs[i] })); } catch (_) { r = null; }
      again.disabled = false;
      const u = r && r.uba;
      if (!r || (u && u.error)) { const e = (u && u.error) || '查詢失敗'; await load(); if (token) msg.textContent = e + '，已換一張新的驗證碼，請重新輸入'; return; }
      Object.assign(res, u.res || {});
      i++;
      if (i < legs.length) { label(); await load(); return; }
      // 全部段的驗證碼都輸入完：查兩家航空公司，列成一張表
      box.querySelectorAll('input,button').forEach(x => { x.disabled = true; }); img.remove(); cap.textContent = '立榮驗證碼已輸入'; msg.textContent = '查詢兩家航空公司中…';
      let list;
      try { list = await window.desk.ask('\u0001uba ' + JSON.stringify({ op: 'list', plan: b.plan, res })); } catch (_) { list = '查詢失敗，請再試一次'; }
      msg.textContent = '';
      show(list);
    }
    go.addEventListener('click', query);
    code.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); query(); } });
    again.addEventListener('click', load);
    if (legs.length) { label(); load(); } else cap.textContent = '';
    return box;
  }

  // 熊寶系統的回覆：純文字，或是 { blocks, files }
  function show(reply) {
    if (reply && reply.lanternList) return DM.lnList(reply.lanternList);
    if (reply && reply.lanternInfo) return DM.lnInfo(reply.lanternInfo);
    if (typeof reply === 'string' || !reply || !Array.isArray(reply.blocks)) return add(String(reply || '熊寶系統沒有回覆，請再試一次'), 'bear');
    const d = bubble('bear rich');
    const titleText = (reply.blocks.find(x => x.type === 'title') || {}).text || '';
    const imgs = [], texts = [], plains = [];
    let cardOf = null;
    for (const b of reply.blocks) {
      if (b.type === 'title' || b.type === 'head' || b.type === 'text' || b.type === 'pub') plains.push(b.text);
      if (b.type === 'table') {
        const title = b.title || titleText || '表格';
        const [t] = tableEl(b, title);
        d.append(t);
        imgs.push(() => tableCanvas(b, title));
        continue;
      }
      // 立榮候補：對話框顯示立榮的驗證碼圖，使用者自己看圖輸入後按「查詢」（不做任何辨識；每次都由使用者按下才送出）
      if (b.type === 'uba') { d.appendChild(ubaEl(b)); continue; }
      // 路線 DM：點一下用瀏覽器開大圖
      if (b.type === 'dm') {
        const fig = document.createElement('figure');
        fig.className = 'b-dm';
        const img = document.createElement('img');
        img.alt = b.alt || ''; img.referrerPolicy = 'no-referrer'; img.src = b.src;
        img.addEventListener('click', () => window.open(b.src));
        fig.appendChild(img);
        if (b.caption) { const c = document.createElement('figcaption'); c.textContent = b.caption; fig.appendChild(c); }
        d.appendChild(fig);
        continue;
      }
      // 只打日期：那天有資料的項目，點一列就查那一種
      if (b.type === 'pick') {
        const t = document.createElement('table');
        t.className = 'b-table b-pick';
        const hr = document.createElement('tr');
        (b.head || []).forEach(h => { const th = document.createElement('th'); th.textContent = h; hr.appendChild(th); });
        t.appendChild(hr);
        (b.rows || []).forEach((row, i) => {
          const r = document.createElement('tr');
          r.title = '點一下查看';
          row.forEach((v, c) => {
            const cell = document.createElement(c === 0 ? 'th' : 'td'); cell.textContent = v;
            const st = b.styles && b.styles[i] && b.styles[i][c];
            if (st) { cell.style.background = st[0]; cell.style.color = st[1]; }
            r.appendChild(cell);
          });
          r.addEventListener('click', () => {
            const cmd = (b.cmds || [])[i];
            if (!cmd) return;
            // 免稅卡：日期先填好，等輸入航班、離境時間（即時預覽）
            if (/^免稅卡 /.test(cmd)) { input.value = cmd.replace(/^免稅卡 \d{4}\//, '免稅卡 ') + ' '; input.focus(); scheduleLive(); return; }
            input.value = cmd; form.requestSubmit();
          });
          t.appendChild(r);
        });
        const hint = document.createElement('div');
        hint.className = 'b-hint';
        hint.textContent = '👆 點要看的那一項';
        d.append(t, hint);
        imgs.push(() => tableCanvas({ head: b.head, rows: b.rows, styles: b.styles }, titleText || '查詢結果'));
        continue;
      }
      // 每一種各自的一鍵複製（只打地區時）
      if (b.type === 'copy') { texts.push(b.text); continue; }
      // 有圖片的景點、廟宇：資料＋圖片同一個框；點框把「資料＋圖片」複製成一張圖片
      if (b.type === 'card') {
        const box = document.createElement('div');
        box.className = 'b-pub b-card';
        box.style.cursor = 'default';
        const tx = document.createElement('div'); tx.textContent = b.text;
        const img = document.createElement('img');
        img.className = 'b-img'; img.alt = ''; img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => { if (!img.dataset.retry && b.full) { img.dataset.retry = '1'; img.removeAttribute('crossorigin'); img.src = b.full; } else img.remove(); });
        img.src = b.img;
        box.append(tx, img);
        d.append(box);
        plains.push(b.text);
        cardOf = { text: b.text, img };
        continue;
      }
      if (b.type === 'pub') {
        const el = document.createElement('div');
        el.className = 'b-pub';
        el.textContent = b.text;
        d.appendChild(el);
        continue;
      }
      const el = document.createElement(b.type === 'link' ? 'a' : 'div');
      el.className = 'b-' + b.type;
      el.textContent = b.text;
      if (b.type === 'link') { el.href = b.url; el.addEventListener('click', e => { e.preventDefault(); window.open(b.url); }); }
      d.appendChild(el);
    }
    // 回覆下方：一鍵複製內容轉圖片、輸出發表用文字（查機位驗證碼、只有選單的不加）
    if (reply.copy) texts.push(reply.copy);
    const text = texts.length ? texts.join('\n\n') : plains.filter(Boolean).join('\n\n');
    const onlyPick = reply.blocks.some(x => x.type === 'pick') && !reply.blocks.some(x => x.type === 'table') && /^\d{4}\/|選|點要/.test(titleText);
    if (!reply.blocks.some(x => x.type === 'uba') && !onlyPick && (imgs.length || cardOf || text)) {
      const makeImg = () => cardOf ? textCanvas(titleText, cardOf.text, cardOf.img) : imgs.length ? stackCanvas(imgs.map(f => f())) : textCanvas(titleText, plains.filter((x, i) => !(i === 0 && x === titleText)).join('\n'));
      outRow(d, makeImg, text);
    }
    if (Array.isArray(reply.files) && reply.files.length) {
      const row = document.createElement('div');
      row.className = 'files';
      for (const f of reply.files) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = f.label;
        btn.addEventListener('click', () => saveFile(btn, f.name, txtData(f.content)));
        row.appendChild(btn);
      }
      d.appendChild(row);
    }
    scroll();
  }

  // ---------- 免稅卡（航班卡）：例如「11/16 高雄 AE361 10:00」 ----------
  // 底圖與座標沿用「航班卡產生器」
  const CARD = {
    size: 220, minSize: 100, checkSize: 250, color: '#000000',
    family: '"微軟正黑體", "Microsoft JhengHei", "PingFang TC", Arial, sans-serif',
    check: { airport: { x: 305, y: 2530 }, port: { x: 300, y: 3585 } },
    text: { date: { x: 1100, y: 4420 }, flight: { x: 2550, y: 4420 }, time: { x: 1100, y: 4960 }, dest: { x: 2550, y: 4960 } },
    rightRatio: 0.97, rightPadding: 10
  };
  const PORT_DEST = '嘉義布袋港';
  const DEST_RULES = [
    { keys: ['台中', '臺中'], value: '台中清泉崗' },
    { keys: ['台北', '臺北'], value: '台北松山' },
    { keys: ['臺南'], value: '台南' },
    { keys: ['高雄'], value: '高雄小港', transport: 'airport' },
    { keys: ['嘉義', '布袋', '布袋港'], value: PORT_DEST, transport: 'port' }
  ];
  const AIRLINES = { B7: '立榮航空', AE: '華信航空' };
  const pad2 = n => String(n).padStart(2, '0');

  // live：打字途中用，資料不齊也先回傳（缺的欄位空白）；送出時要日期、時間都有
  function parseCard(text, live) {
    const named = /^免稅卡/.test(text);
    const s = text.replace(/^免稅卡\s*/, '').trim();
    const tokens = s.split(/\s+/);
    let date = '', time = '', flight = '', transport = '';
    const rest = [];
    for (const t of tokens) {
      let m;
      if (!date && (m = t.match(/^(?:\d{4}[\/\-.])?(\d{1,2})[\/\-.](\d{1,2})$/))) date = `${pad2(m[1])}/${pad2(m[2])}`;
      else if (!time && (m = t.match(/^(\d{1,2})[:：](\d{2})$/))) time = `${pad2(m[1])}:${m[2]}`;
      else if (!flight && (m = t.toUpperCase().match(/^(B7|AE|DA)-?(\d{2,4})$/))) { flight = `${m[1]}-${m[2]}`; transport = 'airport'; }
      else if (/^[\d\/\-.:：]+$/.test(t) || (live && /^(B7|AE|DA)-?\d{0,1}$/i.test(t))) continue;   // 還沒打完的日期、時間、航班
      else rest.push(t);
    }
    if (live) {
      // 看得出是免稅卡才即時顯示：有航班代號加日期或時間、或日期加時間、或開頭打「免稅卡」
      if (!(named || (flight && (date || time)) || (date && time))) return null;
    } else if (!date || !time) return null;
    if (!flight) {
      // 沒有航班代號：第一個不是地名的當船名，當成船班
      const idx = rest.findIndex(t => !/港|嘉義|布袋|高雄|台南|臺南|台中|臺中|台北|臺北/.test(t));
      if (idx >= 0) { flight = rest.splice(idx, 1)[0]; transport = 'port'; }
    }
    let dest = rest.join(' ');
    const rule = DEST_RULES.find(r => r.keys.includes(dest) && (!r.transport || r.transport === transport));
    if (rule) dest = rule.value;
    if (!dest && transport === 'port') dest = PORT_DEST;
    if (!live && !flight) return null;
    return { date, time, flight, dest, transport };
  }

  // 底圖：照「航班卡產生器」原本的方式，從 Google Drive 載入（先用可匯出 JPG 的方式，失敗再改為僅顯示）
  const BG_FILE_ID = '1dJADWzapJZLBWNMiTBY9Xi5WjKwmcUxh';
  // Drive 縮圖網址會先轉址，轉址那一步沒有跨網域許可，所以先直接讀轉址後的同一張圖（可匯出 JPG）
  const BG_URLS = [
    `https://lh3.googleusercontent.com/d/${BG_FILE_ID}=w10000`,
    `https://drive.google.com/thumbnail?id=${BG_FILE_ID}&sz=w10000`,
    `https://drive.google.com/uc?export=view&id=${BG_FILE_ID}`
  ];
  function loadImage(url, useCORS) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      if (useCORS) image.crossOrigin = 'anonymous';
      image.referrerPolicy = 'no-referrer';
      const timer = setTimeout(() => { image.onload = image.onerror = null; image.src = ''; reject(new Error('timeout')); }, 20000);
      image.onload = () => { clearTimeout(timer); image.naturalWidth ? resolve(image) : reject(new Error('invalid')); };
      image.onerror = () => { clearTimeout(timer); reject(new Error('error')); };
      image.src = url;
    });
  }
  let bg = null;
  function background() {
    if (bg) return bg;
    bg = (async () => {
      for (const useCORS of [true, false]) {
        for (const url of BG_URLS) {
          try { const img = await loadImage(url, useCORS); img.exportable = useCORS; return img; } catch (_) { /* 換下一個 */ }
        }
      }
      throw new Error('免稅卡底圖載入失敗，請確認網路，以及 Drive 圖片已開放「知道連結的任何人」檢視');
    })();
    bg.catch(() => { bg = null; });
    return bg;
  }

  function destRight(ctx, canvas) {
    const fallback = Math.round(canvas.width * CARD.rightRatio) - CARD.rightPadding;
    const startX = CARD.text.dest.x, width = canvas.width - startX;
    if (width <= 0) return fallback;
    try {
      const edges = [0.25, 0.4, 0.55].map(r => Math.round(CARD.text.dest.y - CARD.size * r)).map(y => {
        const data = ctx.getImageData(startX, y, width, 1).data;
        for (let i = 0; i < width; i++) {
          const p = i * 4;
          if (data[p] < 200 || data[p + 1] < 200 || data[p + 2] < 200) return startX + i;
        }
        return canvas.width;
      }).sort((a, b) => a - b);
      const limit = edges[1] - CARD.rightPadding;
      return limit > startX ? limit : fallback;
    } catch (_) { return fallback; }
  }

  async function drawCard(c, canvas = document.createElement('canvas')) {
    const img = await background();
    if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) { canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    if (img.destRight == null) img.destRight = destRight(ctx, canvas);   // 白色區塊右緣只跟底圖有關，算一次就好
    const right = img.destRight;
    const font = size => `bold ${size}px ${CARD.family}`;
    const pos = CARD.text;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = CARD.color;
    const chk = CARD.check[c.transport];
    if (chk) { ctx.font = `bold ${CARD.checkSize}px Arial`; ctx.fillText('✔', chk.x, chk.y); }
    ctx.font = font(CARD.size);
    if (c.date) ctx.fillText(c.date, pos.date.x, pos.date.y);
    if (c.time) ctx.fillText(c.time, pos.time.x, pos.time.y);
    const airline = c.transport === 'airport' ? AIRLINES[c.flight.slice(0, 2)] : '';
    if (airline) { ctx.fillText(airline, pos.flight.x, pos.flight.y - 120); ctx.fillText(c.flight, pos.flight.x, pos.flight.y + 140); }
    else if (c.flight) ctx.fillText(c.flight, pos.flight.x, pos.flight.y);
    if (c.dest) {
      let s = CARD.size;
      const ink = t => { const m = ctx.measureText(t); return m.actualBoundingBoxRight > 0 ? m.actualBoundingBoxRight : m.width; };
      ctx.font = font(s);
      while (s > CARD.minSize && pos.dest.x + ink(c.dest) > right) { s -= 5; ctx.font = font(s); }
      ctx.fillText(c.dest, pos.dest.x, pos.dest.y);
    }
    canvas.exportable = img.exportable;
    return canvas;
  }

  const cardInfo = c => [`離境日期：${c.date || '（未填）'}`, `${c.transport === 'port' ? '船班' : '航班'}：${c.flight || '（未填）'}`, `離境時間：${c.time || '（未填）'}`, `目的地：${c.dest || '（未填）'}`].join('\n');
  function thumb(canvas, img) {
    const small = document.createElement('canvas');
    small.width = 280; small.height = Math.round(canvas.height * 280 / canvas.width);
    small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
    img.src = small.toDataURL('image/jpeg', 0.9);
  }

  // ---------- 免稅卡即時顯示：打字時就更新預覽（和航班卡產生器一樣） ----------
  let live = null, liveTimer = 0, liveSeq = 0;
  const liveCanvas = document.createElement('canvas');
  function clearLive() { clearTimeout(liveTimer); liveSeq++; if (live) { live.box.remove(); live = null; } }
  function scheduleLive() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(updateLive, 120);
  }
  async function updateLive() {
    const c = parseCard(input.value.trim().replace(/\s+/g, ' '), true);
    if (!c) { clearLive(); return; }
    const seq = ++liveSeq;
    if (!live) {
      const box = bubble('bear rich live');
      const title = document.createElement('div'); title.className = 'b-title'; title.textContent = '免稅卡（即時預覽）';
      const info = document.createElement('div'); info.className = 'b-text';
      const img = document.createElement('img'); img.className = 'card'; img.addEventListener('load', scroll);
      box.append(title, info, img);
      live = { box, info, img };
    }
    live.info.textContent = cardInfo(c) + (bg ? '' : '\n底圖載入中…');
    scroll();
    try {
      await drawCard(c, liveCanvas);
      if (seq !== liveSeq || !live) return;
      live.info.textContent = cardInfo(c) + (date_time_ok(c) ? '\n按 Enter 或「送出」產生可下載的免稅卡' : '');
      thumb(liveCanvas, live.img);
    } catch (e) { if (live && seq === liveSeq) live.info.textContent = cardInfo(c) + '\n⚠️ ' + e.message; }
  }
  const date_time_ok = c => !!(c.date && c.time && c.flight);
  input.addEventListener('input', scheduleLive);

  async function dutyFree(c) {
    const d = bubble('bear rich');
    const title = document.createElement('div');
    title.className = 'b-title';
    title.textContent = '免稅卡';
    const info = document.createElement('div');
    info.className = 'b-text';
    info.textContent = cardInfo(c);
    d.append(title, info);
    scroll();
    let canvas;
    try { canvas = await drawCard(c); } catch (e) { info.textContent += '\n⚠️ ' + e.message; return; }
    const prev = document.createElement('img');
    prev.className = 'card';
    thumb(canvas, prev);
    if (!canvas.exportable) info.textContent += '\n⚠️ 底圖只能顯示、無法匯出 JPG，請確認 Drive 圖片已開放「知道連結的任何人」檢視';
    const row = document.createElement('div');
    row.className = 'files';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '⬇ 下載免稅卡 JPG';
    const name = `免稅航班卡_${c.date.replace(/\//g, '')}_${c.flight}.jpg`;
    btn.addEventListener('click', () => canvas.toBlob(async b => { if (b) saveFile(btn, name, new Uint8Array(await b.arrayBuffer())); }, 'image/jpeg', 0.85));
    // 一鍵複製圖片：直接放進剪貼簿，可直接貼上（下載照舊）
    const cp = document.createElement('button');
    cp.type = 'button';
    cp.textContent = '📋 一鍵複製圖片';
    cp.addEventListener('click', () => {
      try {
        canvas.toBlob(async b => {
          if (!b) { cp.textContent = '⚠️ 圖片複製失敗'; return; }
          try {
            await window.desk.copyImage(new Uint8Array(await b.arrayBuffer()));
            cp.textContent = '✅ 已複製，可直接貼上';
          } catch (_) { cp.textContent = '⚠️ 圖片複製失敗'; }
          setTimeout(() => { cp.textContent = '📋 一鍵複製圖片'; }, 3000);
        }, 'image/png');
      } catch (_) { cp.textContent = '⚠️ 底圖無法匯出，不能複製'; }
    });
    row.append(btn, cp);
    d.append(prev, row);
    prev.addEventListener('load', scroll);
    scroll();
  }

  add('要查什麼或記什麼，直接打給我（不用照固定格式）：\n11/15 分海\n11/15 潮汐\n11/14 宵夜 111\n澎南 湖西 美食\n白沙 早餐\n馬公 景點\n2027元宵\n當前航班\n11/16 高雄 AE361 10:00（免稅卡）', 'bear');

  /* ── DM 判讀更新：輸入廟名列出廟宇（表格＋修改按鈕）；丟 DM（拖曳、貼上、DM 按鈕）自動判讀；
        對照表「更新前｜更新後（可修改）」，按送出才寫入，寫入後重新讀取再出現 ── */
  const DM = (() => {
    const F = ['元宵主題', '元宵特色', '元宵活動日期範圍', '元宵活動時間', '元宵活動內容', '元宵活動DM',
      '參加政府單位活動', '政府活動名稱', '政府活動日期範圍', '政府活動時間', '政府活動內容', '政府活動DM'];
    const TOKEN = '〔這張DM〕';
    const TOWN = { '馬公市': ['#b91c1c', '#fee2e2'], '湖西鄉': ['#15803d', '#dcfce7'], '白沙鄉': ['#1d4ed8', '#dbeafe'],
      '西嶼鄉': ['#a16207', '#fef3c7'], '望安鄉': ['#7e22ce', '#f3e8ff'], '七美鄉': ['#be185d', '#fce7f3'] };
    const css = document.createElement('style');
    css.textContent = `
      .dm-t{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:4px;font-size:13px}
      .dm-t th{background:#3f3f46;color:#fff;font-weight:400;padding:5px 6px;text-align:left;font-size:12px}
      .dm-t td{padding:5px 6px;border-bottom:2px solid #fff;vertical-align:middle;color:#1f2937;word-break:break-word}
      .dm-t td.k{color:#fff}
      .dm-t tr.lx td.k{background:#c2410c}.dm-t tr.lx td{background:#ffedd5}.dm-t tr.lx td.k{background:#c2410c}
      .dm-t tr.gv td.k{background:#6d28d9}.dm-t tr.gv td{background:#ede9fe}.dm-t tr.gv td.k{background:#6d28d9}
      .dm-t tr.tp td.k{background:#57534e}.dm-t tr.tp td{background:#f5f5f4;vertical-align:top}.dm-t tr.tp td.k{background:#57534e}
      .dm-t tr.ch td.o,.dm-t tr.ch td.n{outline:2px solid #b91c1c;outline-offset:-2px}
      .dm-t td.o{white-space:pre-wrap;vertical-align:top}.dm-t tr.lx td,.dm-t tr.gv td{vertical-align:top}
      .dm-t textarea{width:100%;box-sizing:border-box;border:1px solid #d6d3d1;border-radius:4px;font:inherit;font-size:12px;padding:3px 4px;resize:vertical;min-height:26px;color:#1f2937;background:#fff}
      .dm-b{display:inline-block;white-space:nowrap;background:#b91c1c;color:#fff;border:1px solid #991b1b;border-radius:6px;padding:4px 12px;font:inherit;font-size:12px;cursor:pointer}
      .dm-b:disabled{opacity:.5;cursor:default}
      .dm-ok{font-size:12px;color:#166534;margin-top:4px}.dm-err{font-size:12px;color:#b91c1c;margin-top:4px}
      .dm-row{display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap}
      .dm-row input{font:inherit;font-size:14px;padding:4px 8px;border:1.5px solid #d6bd96;border-radius:8px;min-width:0;flex:1}
      .dm-img{display:block;max-width:160px;max-height:160px;border-radius:8px;margin-top:4px}
      #dmPick{font:inherit;font-weight:bold;padding:6px 10px;border:1.5px solid #c2410c;border-radius:10px;background:#fff;color:#c2410c;cursor:pointer}
      .msg.dm-wide{max-width:97%}
      .msg.dm-wide .b-title,.msg.dm-wide .b-head{font-weight:400}
      .msg.dm-wide .files button{color:#1f2937;border-color:#876c4b;font-weight:400}`;
    document.head.appendChild(css);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const ask = async o => { const r = await window.desk.ask('\u0001dm ' + JSON.stringify(o)); return (r && r.dm) || { error: '熊寶系統沒有回覆，請再試一次' }; };
    let T = null, pending = null;
    async function load(force) {
      if (T && !force) return T;
      const r = await ask({ op: 'temples' });
      if (r.error) throw new Error(r.error);
      T = r; return T;
    }
    const ci = k => T.head.findIndex(h => h === k || h.indexOf(k) === 0);
    const obj = r => ({ town: r[ci('區域(鄉市)')] || '', vil: r[ci('區域(村里)')] || '', name: r[ci('廟宇名稱')] || '', deity: r[ci('主祀')] || '',
      v: Object.fromEntries(F.map(f => [f, String(r[ci(f)] == null ? '' : r[ci(f)])])) });
    const norm = s => String(s).replace(/[\s\-－‧·・()（）]/g, '');
    const all = () => T.rows.map(obj);
    const byName = q => { const n = norm(q); return all().filter(t => norm(t.name).includes(n) || (n.length >= 3 && n.includes(norm(t.name)))); };
    function inText(txt) {
      const n = norm(txt), list = all();
      const full = list.filter(t => norm(t.name).length >= 3 && n.includes(norm(t.name)));
      if (full.length) return full;
      return list.filter(t => { const b = norm(String(t.name).replace(/^.*?[-－]/, '')); return b.length >= 3 && n.includes(b); });
    }
    const looks = q => !/\d/.test(q) && q.length >= 2 && q.length <= 14 && /宮|廟|殿|祠|寺|堂|館|壇|府|亭|巖|岩/.test(q);

    /* DM 文字判讀：日期、時間、主辦單位、活動名稱、說明（說明不帶年份，句子用「。」） */
    function parse(raw) {
      const t = String(raw || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248))
        .replace(/：/g, ':').replace(/[～〜~—–至到]/g, m => /[至到]/.test(m) ? m : '-').replace(/\r/g, '');
      const lines = t.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
      const ds = [];
      for (const m of t.matchAll(/(?:(\d{4}|1\d{2})\s*[\/.年]\s*)?(\d{1,2})\s*[\/.月]\s*(\d{1,2})\s*日?/g)) {
        const y = m[1] ? (+m[1] < 1000 ? +m[1] + 1911 : +m[1]) : 2027, mo = +m[2], d = +m[3];
        if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) ds.push(`${y}/${String(mo).padStart(2, '0')}/${String(d).padStart(2, '0')}`);
      }
      const uniq = [...new Set(ds)].sort();
      const date = !uniq.length ? '' : uniq.length === 1 ? uniq[0] : `${uniq[0]}-${uniq[uniq.length - 1]}`;
      const tm = t.match(/(\d{1,2}):(\d{2})\s*[-至到]\s*(\d{1,2}):(\d{2})/);
      const time = tm ? `${tm[1].padStart(2, '0')}:${tm[2]}-${tm[3].padStart(2, '0')}:${tm[4]}` : '';
      const unit = /文化局/.test(t) ? '文化局' : /澎管處|國家風景區|風景區管理處/.test(t) ? '澎管處' : '';
      const skip = /\d{1,2}\s*[\/.月]\s*\d{1,2}|\d{1,2}:\d{2}|電話|地址|主辦|協辦|承辦|指導|贊助|單位|http|www/;
      const cand = lines.filter(l => !skip.test(l) && l.length >= 4 && l.length <= 22);
      const name = (cand.find(l => /活動|乞龜|祈龜|摸彩|擲筊|祈福|遶境|繞境|踩街|龜|燈|元宵/.test(l)) || cand[0] || '').replace(/[。，,]$/, '');
      const rest = lines.filter(l => l !== name && !/電話|地址|http|www|日期|時間|地點/.test(l) && !/\d{1,2}\s*[\/.月]\s*\d{1,2}|\d{1,2}:\d{2}/.test(l) && !/^[^\s，。、]{2,8}(宮|廟|殿|祠|寺|堂|館|壇|府|亭|巖|岩)$/.test(l))
        .map(l => l.replace(/(\d{4}|1\d{2})\s*年\s*/g, '').replace(/\b\d{4}\s*\/\s*(?=\d{1,2}\s*\/)/g, ''));
      const content = rest.map(l => /[。！？!?]$/.test(l) ? l : l + '。').join('').replace(/、。/g, '、').replace(/。{2,}/g, '。');
      return { kind: unit ? 'g' : 't', unit, name, date, time, content };
    }
    /* 判讀結果併進原本資料：政府活動照參加政府單位活動的順序，兩個以上單位用「｜」 */
    function merge(v, p, hasImg) {
      const a = { ...v };
      if (p.kind === 't') {
        if (p.name) a['元宵特色'] = p.name;
        if (p.date) a['元宵活動日期範圍'] = p.date;
        if (p.time) a['元宵活動時間'] = p.time;
        if (p.content) a['元宵活動內容'] = p.content;
        if (hasImg) a['元宵活動DM'] = TOKEN;
        return a;
      }
      const units = String(v['參加政府單位活動'] || '').split(/[、,，|｜]/).map(x => x.trim()).filter(Boolean);
      let i = units.indexOf(p.unit);
      if (i < 0) { units.push(p.unit); i = units.length - 1; }
      a['參加政府單位活動'] = units.join('、');
      const put = (k, val) => { const seg = String(v[k] || '').split(/[｜|]/); while (seg.length < units.length) seg.push(''); if (val) seg[i] = val; a[k] = units.length > 1 ? seg.slice(0, units.length).join('｜') : seg[0]; };
      put('政府活動名稱', p.name); put('政府活動日期範圍', p.date); put('政府活動時間', p.time); put('政府活動內容', p.content);
      put('政府活動DM', hasImg ? TOKEN : '');
      return a;
    }

    function list(rows, note) {
      const d = bubble('bear rich dm-wide');
      d.innerHTML = (note ? `<div>${esc(note)}</div>` : '') + `<table class="dm-t"><colgroup><col style="width:18%"><col style="width:18%"><col style="width:28%"><col style="width:20%"><col style="width:16%"></colgroup>
        <tr><th>區域(鄉市)</th><th>區域(村里)</th><th>廟名</th><th>主祀</th><th>修改</th></tr>${rows.map((t, i) => {
          const c = TOWN[t.town] || ['#57534e', '#f5f5f4'];
          return `<tr><td class="k" style="background:${c[0]}">${esc(t.town)}</td><td style="background:${c[1]}">${esc(t.vil)}</td><td style="background:${c[1]}">${esc(t.name)}</td><td style="background:${c[1]}">${esc(t.deity)}</td><td style="background:${c[1]}"><button type="button" class="dm-b" data-i="${i}">修改</button></td></tr>`;
        }).join('')}</table>`;
      d.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => compare(rows[+b.dataset.i])));
      scroll();
    }
    function compare(t, after) {
      const img = pending && pending.image;
      if (!after) after = pending ? merge(t.v, pending.p, !!img) : t.v;
      const d = bubble('bear rich dm-wide');
      d.innerHTML = `<div>${esc(t.name)}（${esc(t.town)} ${esc(t.vil)}）</div>${img ? `<img class="dm-img" src="data:image/jpeg;base64,${img}" alt="">` : ''}
        <table class="dm-t"><colgroup><col style="width:24%"><col style="width:38%"><col style="width:38%"></colgroup>
        <tr><th>欄位</th><th>更新前</th><th>更新後（可修改）</th></tr>${F.map((f, j) => `<tr class="${j < 6 ? 'lx' : 'gv'}${(after[f] || '') !== (t.v[f] || '') ? ' ch' : ''}" data-f="${esc(f)}"><td class="k">${esc(f)}</td><td class="o">${esc(t.v[f] || '（空白）')}</td><td class="n"><textarea rows="${Math.min(6, Math.max(1, Math.ceil(String(after[f] || '').length / 14)))}">${esc(after[f] || '')}</textarea></td></tr>`).join('')}</table>
        <div style="text-align:right;margin-top:6px"><button type="button" class="dm-b dm-send">送出</button></div><div class="dm-msg"></div>`;
      d.querySelectorAll('tr[data-f]').forEach(tr => tr.querySelector('textarea').addEventListener('input', e => tr.classList.toggle('ch', e.target.value !== (t.v[tr.dataset.f] || ''))));
      const btn = d.querySelector('.dm-send'), msg = d.querySelector('.dm-msg');
      btn.addEventListener('click', () => submit(t, d, btn, msg, img));
      pending = null;
      scroll();
    }
    async function submit(t, d, btn, msg, img) {
      const fields = {};
      d.querySelectorAll('tr[data-f]').forEach(tr => { const v = tr.querySelector('textarea').value.trim(); if (v !== (t.v[tr.dataset.f] || '')) fields[tr.dataset.f] = v; });
      if (!Object.keys(fields).length) { msg.className = 'dm-msg dm-err'; msg.textContent = '沒有變動的欄位'; return; }
      const useImg = img && Object.values(fields).some(v => v.includes(TOKEN));
      btn.disabled = true; msg.className = 'dm-msg dm-ok'; msg.textContent = '寫入中…';
      const r = await ask({ op: 'write', name: t.name, village: t.vil, fields, image: useImg ? img : '' });
      if (r.error) {
        btn.disabled = false; msg.className = 'dm-msg dm-err'; msg.textContent = r.error;
        if (r.auth || r.setup) conn(r.setup, msg, () => submit(t, d, btn, msg, img));
        return;
      }
      T = { head: r.head, rows: r.rows };
      msg.className = 'dm-msg dm-ok'; msg.textContent = '寫入完成，已重新讀取最新資料';
      const fresh = all().find(x => x.name === t.name && x.vil === t.vil);
      if (fresh) compare(fresh);
    }
    /* 密碼（和更新連線網址）只放在記憶體，關掉要重新輸入 */
    function conn(needUrl, after, retry) {
      const box = document.createElement('div');
      box.className = 'dm-row';
      box.innerHTML = `${needUrl ? '<input class="dm-u" placeholder="更新連線網址">' : ''}<input class="dm-p" type="password" placeholder="更新密碼"><button type="button" class="dm-b">確認</button>`;
      after.after(box);
      const go = async () => {
        const url = needUrl ? box.querySelector('.dm-u').value.trim() : '', pass = box.querySelector('.dm-p').value;
        if ((needUrl && !url) || !pass) return;
        await ask({ op: 'conn', url, pass });
        box.remove(); retry();
      };
      box.querySelector('.dm-b').addEventListener('click', go);
      box.querySelector('.dm-p').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } });
      box.querySelector('input').focus();
      scroll();
    }
    async function text(q) {
      if (!looks(q)) return false;
      try { await load(); } catch (_) { return false; }
      const rows = byName(q);
      if (!rows.length) return false;
      lnList({ title: q, rows: rows.map(t => ({ town: t.town, vil: t.vil, name: t.name, deity: t.deity })) });
      return true;
    }
    /* 元宵／廟宇列表：區域(鄉市)-區域(村里)、廟名、主祀、修改；按修改出現修改區塊，點其他格看廟宇資訊＋元宵活動資訊 */
    const area = t => [t.town, t.vil].filter(Boolean).join('-');
    function btnRow(d, img, pubOf, name) {
      const row = document.createElement('div'); row.className = 'files';
      const b1 = document.createElement('button'); b1.type = 'button'; b1.textContent = '一鍵複製內容轉圖片';
      b1.addEventListener('click', () => img().toBlob(async blob => {
        if (!blob) return;
        try { await window.desk.copyImage(new Uint8Array(await blob.arrayBuffer())); b1.textContent = '✅ 已複製成圖片'; } catch (_) { b1.textContent = '⚠️ 圖片複製失敗'; }
        setTimeout(() => { b1.textContent = '一鍵複製內容轉圖片'; }, 2500);
      }, 'image/png'));
      const b2 = document.createElement('button'); b2.type = 'button'; b2.textContent = '輸出發表用文字';
      b2.addEventListener('click', async () => {
        const text = await pubOf();
        if (!text) { b2.textContent = '沒有元宵活動可發表'; setTimeout(() => { b2.textContent = '輸出發表用文字'; }, 2500); return; }
        saveFile(b2, String(name).replace(/[\\/:*?"<>|\s]+/g, '_') + '_發表用文字.txt', txtData(text));
      });
      row.append(b1, b2); d.appendChild(row);
    }
    const stack = cvs => { const w = Math.max(...cvs.map(c => c.width)), h = cvs.reduce((n, c) => n + c.height, 0), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); let y = 0; cvs.forEach(x => { g.drawImage(x, 0, y); y += x.height; }); return c; };
    function lnList(data) {
      const rows = data.rows || [];
      const d = bubble('bear rich dm-wide');
      d.innerHTML = `<div class="b-title">${esc(data.title)}</div><table class="dm-t"><colgroup><col style="width:33%"><col style="width:27%"><col style="width:21%"><col style="width:19%"></colgroup>
        <tr><th>區域(鄉市)-區域(村里)</th><th>廟名</th><th>主祀</th><th>修改</th></tr>${rows.map((t, i) => {
          const c = TOWN[t.town] || ['#57534e', '#f5f5f4'];
          return `<tr data-r="${i}" style="cursor:pointer"><td class="k" style="background:${c[0]}">${esc(area(t))}</td><td style="background:${c[1]}">${esc(t.name)}</td><td style="background:${c[1]}">${esc(t.deity)}</td><td style="background:${c[1]}"><button type="button" class="dm-b" data-e="${i}">修改</button></td></tr>`;
        }).join('')}</table>`;
      d.querySelectorAll('tr[data-r]').forEach(tr => tr.addEventListener('click', async e => {
        const t = rows[+tr.dataset.r];
        if (e.target.closest('[data-e]')) {
          try { await load(); } catch (err) { add(err.message, 'bear'); return; }
          const full = all().find(x => x.name === t.name && x.vil === t.vil);
          if (full) compare(full); else add('讀不到這間廟的資料，請再試一次', 'bear');
          return;
        }
        const wait = add('熊寶處理中…', 'bear wait');
        let r = null; try { r = await window.desk.ask('\u0001ln ' + JSON.stringify({ op: 'info', name: t.name, vil: t.vil })); } catch (_) { r = null; }
        wait.remove();
        if (r && r.lanternInfo) lnInfo(r.lanternInfo); else add(typeof r === 'string' ? r : '讀不到這間廟的資訊，請再試一次', 'bear');
      }));
      btnRow(d, () => tableCanvas({ head: ['區域(鄉市)-區域(村里)', '廟名', '主祀'], rows: rows.map(t => [area(t), t.name, t.deity]) }, data.title),
        async () => {
          if (data.pub) return data.pub;
          let r = null; try { r = await window.desk.ask('\u0001ln ' + JSON.stringify({ op: 'pub', list: rows.map(t => ({ name: t.name, vil: t.vil })) })); } catch (_) { r = null; }
          return r && r.pub ? `${data.title}\n\n${r.pub}` : '';
        }, data.title);
      scroll();
    }
    function lnInfo(x) {
      const d = bubble('bear rich dm-wide');
      /* 廟宇資訊：每個欄位不同顏色（區域用該鄉市的顏色） */
      const town = String((x.temple.find(r => r[0] === '區域') || [, ''])[1]).split('-')[0];
      const FC = { '區域': TOWN[town] || ['#57534e', '#f5f5f4'], '廟名': ['#0f766e', '#ccfbf1'], '主祀': ['#a16207', '#fef3c7'], '地址': ['#4d7c0f', '#ecfccb'],
        '電話': ['#0369a1', '#e0f2fe'], '廟宇史蹟': ['#9f1239', '#ffe4e6'], '傳說': ['#3f3f46', '#f4f4f5'] };
      const tbl = (rows, cls) => `<table class="dm-t"><colgroup><col style="width:28%"><col style="width:72%"></colgroup>${rows.map(([k, v]) => { const c = cls === 'tp' && FC[k]; return `<tr class="${typeof cls === 'function' ? cls(k) : cls}"><td class="k"${c ? ` style="background:${c[0]}"` : ''}>${esc(k)}</td><td style="white-space:pre-wrap${c ? `;background:${c[1]}` : ''}">${esc(v)}</td></tr>`; }).join('')}</table>`;
      d.innerHTML = `${x.pic ? `<img class="b-img" src="${esc(x.pic)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<div class="b-title">${esc(x.name)}</div>
        <div class="b-head">廟宇資訊</div>${tbl(x.temple, 'tp')}${x.lantern.length ? `<div class="b-head">元宵活動資訊</div>${tbl(x.lantern, k => k === '參加政府單位活動' ? 'gv' : 'lx')}` : ''}`;
      const img = () => stack([tableCanvas({ head: ['廟宇資訊', ''], rows: x.temple }, x.name), ...(x.lantern.length ? [tableCanvas({ head: ['元宵活動資訊', ''], rows: x.lantern }, '')] : [])]);
      btnRow(d, img, async () => x.pub, x.name);
      scroll();
    }
    /* 圖片：縮到 1600px 內轉 JPEG，判讀後找廟名；找到一間直接出對照表，多間先列表，找不到請輸入廟名 */
    function shrink(file) {
      return new Promise((ok, no) => {
        const url = URL.createObjectURL(file), im = new Image();
        im.onload = () => { const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.88).split(',')[1]); };
        im.onerror = () => { URL.revokeObjectURL(url); no(new Error('讀不到這張圖片')); };
        im.src = url;
      });
    }
    async function image(file) {
      if (!file || !/^image\//.test(file.type)) return;
      let b64;
      try { b64 = await shrink(file); } catch (e) { add(e.message, 'bear'); return; }
      const me = bubble('me'); me.innerHTML = `<img class="dm-img" src="data:image/jpeg;base64,${b64}" alt="">`;
      const wait = add('熊寶判讀 DM 中…', 'bear wait');
      const go = async () => {
        const r = await ask({ op: 'ocr', image: b64 });
        if (r.error) {
          wait.textContent = r.error; wait.className = 'msg bear';
          if (r.auth || r.setup) conn(r.setup, wait, () => { wait.textContent = '熊寶判讀 DM 中…'; wait.className = 'msg bear wait'; go(); });
          return;
        }
        wait.remove();
        try { await load(); } catch (e) { add(e.message, 'bear'); return; }
        pending = { p: parse(r.text), image: b64 };
        const c = inText(r.text);
        if (c.length === 1) compare(c[0]);
        else if (c.length > 1) list(c, '這張 DM 對到這幾間，點要修改的那一間：');
        else add('DM 上找不到廟名，請輸入廟名（例如：龍德宮），再點「修改」', 'bear');
      };
      go();
    }
    /* DM 按鈕＋拖曳＋貼上 */
    const pick = document.createElement('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.hidden = true;
    const pb = document.createElement('button'); pb.type = 'button'; pb.id = 'dmPick'; pb.textContent = 'DM'; pb.title = '上傳 DM 判讀更新';
    form.insertBefore(pb, send); form.appendChild(pick);
    pb.addEventListener('click', () => pick.click());
    pick.addEventListener('change', () => { image(pick.files[0]); pick.value = ''; });
    document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    document.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) { e.preventDefault(); image(f); } });
    document.addEventListener('paste', e => { const it = [...((e.clipboardData && e.clipboardData.items) || [])].find(x => /^image\//.test(x.type)); if (it) { e.preventDefault(); image(it.getAsFile()); } });
    return { text, lnList, lnInfo };
  })();

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || send.disabled) return;
    const one = text.replace(/\s+/g, ' ');
    const draft = parseCard(one, true);
    clearLive();
    add(text, 'me');
    input.value = '';
    send.disabled = true;
    try {
      const card = parseCard(one);
      if (card) await dutyFree(card);
      else if (draft) {
        const lack = [!draft.date && '離境日期', !draft.flight && '航班', !draft.time && '離境時間'].filter(Boolean);
        add(`免稅卡還缺：${lack.join('、')}\n例如：11/16 高雄 AE361 10:00`, 'bear');
      } else {
        if (await DM.text(one)) return;
        const wait = add('熊寶處理中…', 'bear wait');
        let reply;
        try { reply = await window.desk.ask(text); } catch (_) { reply = '連不上熊寶系統，請確認網路後再試一次'; }
        wait.remove();
        show(reply);
      }
    } finally {
      send.disabled = false;
      input.focus();
    }
  });

  // 右上角：－ 縮小（只留標題列）；□ 放到最大（和瀏覽器一樣佔滿畫面），放大後變 ❐ 回到原本大小
  const miniBtn = document.getElementById('mini'), restoreBtn = document.getElementById('restore');
  let maxed = false;
  function setMax(on) {
    maxed = on;
    document.body.classList.toggle('max', on);
    restoreBtn.textContent = on ? '❐' : '□';
    restoreBtn.title = on ? '還原' : '放到最大';
    restoreBtn.setAttribute('aria-label', restoreBtn.title);
    window.desk.max(on);
  }
  function setMini(on) {
    if (on && maxed) setMax(false);
    document.body.classList.toggle('mini', on);
    miniBtn.disabled = on;
    window.desk.mini(on);
    if (!on) { scroll(); input.focus(); }
  }
  miniBtn.addEventListener('click', () => setMini(true));
  restoreBtn.addEventListener('click', () => {
    // 縮小中：先展開；再按一次才放到最大
    if (document.body.classList.contains('mini')) { setMini(false); return; }
    setMax(!maxed);
    scroll(); input.focus();
  });
  // 點標題列也能縮小／恢復（按鈕本身照舊）
  document.querySelector('header').addEventListener('click', e => {
    if (e.target.closest('button')) return;
    setMini(!document.body.classList.contains('mini'));
  });

  // 點熊寶：和點標題一樣，縮小／恢復切換（恢復時到輸入框打字）
  window.desk.onFocus(toggle => {
    const mini = document.body.classList.contains('mini');
    if (toggle) setMini(!mini); else if (mini) setMini(false); else input.focus();
  });
})();
