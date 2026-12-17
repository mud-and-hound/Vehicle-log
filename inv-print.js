/* ============================================================
   inv-print.js — พิมพ์เอกสารของคลังอุปกรณ์ IT (ต้องโหลดหลัง inv-common.js)
   INV.labelDialog(boxes)  ฉลาก QR หลายดวงต่อแผ่น A4 (2 × 5 = 10 ดวง) มีเส้นประให้ตัด
                           เลือกจำนวนต่อกล่อง + ช่องเริ่ม (ใช้แผ่นสติกเกอร์ที่เหลือต่อได้)
   INV.pickBoxesToPrint()  เลือกหลายกล่องจากรายการ แล้วไปหน้าพิมพ์ฉลาก
   INV.woPrintDialog(D)    พิมพ์ใบงาน: ใบงานอย่างเดียว / ใบงาน + ฉลาก QR / ฉลากอย่างเดียว
                           ใบงานเป็นฟอร์มบริษัท มีโลโก้ ช่องติ๊กสถานะ ช่องกรอก S/N ช่องเซ็นชื่อ
   INV.printLabels(boxes, opts)  พิมพ์ฉลากตรงๆ (opts: copies, start)
   ============================================================ */
(function(){
'use strict';
const { esc, $, $$, ic, meta, brandOf, sheet, toast, fail } = INV;

// หัวกระดาษใบงาน — แก้ชื่อบริษัท / โลโก้ ได้ที่นี่ที่เดียว
const COMPANY = {
  name: 'Mud & Hound Public Company Limited',
  dept: 'IT Department',
  logo: 'assets/brands/MH.png',
};

// แผ่นฉลาก A4 ขอบกระดาษ 8 มม. → พื้นที่ 194 × 281 มม. แบ่ง 2 × 5 ช่อง ช่องละ 96 × 55 มม. (สูงรวม 275 + เว้นบน 2.5)
const COLS = 2, ROWS = 5, PER = COLS * ROWS;

/* ---------- พิมพ์ (ใช้พื้นที่ #invPrint ซ่อนส่วนอื่นของหน้าตอนพิมพ์) ---------- */
const CSS = `
#invPrint{display:none}
@media print{
  @page{size:A4;margin:8mm}
  html,body{background:#fff!important;padding:0!important;margin:0!important}
  body.inv-printing>*:not(#invPrint){display:none!important}
  body.inv-printing::before,body.inv-printing::after{display:none!important}   /* ที่เว้นหัวเว็บจาก ui.js */
  body.inv-printing #invPrint{display:block!important;color:#000;font-family:'Prompt',sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
#invPrint.measure{display:block!important;position:absolute;left:-10000px;top:0;visibility:hidden}
#invPrint .pg{break-after:page;page-break-after:always}
#invPrint .pg:last-child{break-after:auto;page-break-after:auto}

/* ----- แผ่นฉลาก ----- */
#invPrint .lsheet{display:grid;grid-template-columns:repeat(${COLS},96mm);grid-auto-rows:55mm;width:192mm;position:relative;padding-top:2.5mm}   /* เว้นบนให้ ✂ อยู่ในหน้าเดียวกัน */
#invPrint .cell{position:relative;padding:2.5mm;box-sizing:border-box}
#invPrint .cell.cut{outline:.25mm dashed #888;outline-offset:-.125mm}
#invPrint .cell.cut::before{content:'✂';position:absolute;top:-2.1mm;left:3mm;font-size:8pt;line-height:1;color:#888;background:#fff;padding:0 .5mm}
#invPrint .label{width:100%;height:100%;max-width:none;box-sizing:border-box;background:#fff;color:#000;border:.6mm solid #000;border-radius:2mm;
  padding:2.2mm 2.5mm;display:grid;grid-template-columns:36mm 1fr;grid-template-rows:auto 1fr;gap:1.6mm 2mm;align-items:center;overflow:hidden}
#invPrint .label .t{grid-column:1/-1;display:flex;justify-content:space-between;gap:3mm;font-size:7.5pt;font-weight:700;border-bottom:.5mm solid #000;padding-bottom:1mm;white-space:nowrap}
#invPrint .label .t span:last-child{overflow:hidden;text-overflow:ellipsis}
#invPrint .label .qrq{padding:2mm;background:#fff;line-height:0;align-self:start}
#invPrint .label .qrq img,#invPrint .label .qrq canvas{width:32mm!important;height:32mm!important;image-rendering:pixelated}
#invPrint .label .id{font:700 min(16pt, calc(78mm / var(--n,12))) 'JetBrains Mono','Prompt',monospace;white-space:nowrap;line-height:1.15}
#invPrint .label .ln{font-size:8.5pt;line-height:1.3;margin-top:1mm;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
#invPrint .label .how{font-size:6.5pt;color:#555;margin-top:1.2mm;line-height:1.25}
#invPrint .label>div:last-child{align-self:start;padding-top:1.5mm;min-width:0}

/* ----- ใบงาน ----- */
#invPrint .wo{font-size:9pt;line-height:1.35;width:194mm}
#invPrint .wo .hd{display:flex;align-items:center;gap:4mm;border-bottom:.7mm solid #000;padding-bottom:2.5mm}
#invPrint .wo .hd .logo{height:12mm;width:auto}
#invPrint .wo .hd .co{flex:1;min-width:0}
#invPrint .wo .hd .co b{display:block;font-size:10.5pt}
#invPrint .wo .hd .co span{font-size:8pt;color:#444}
#invPrint .wo .hd .ttl{text-align:right}
#invPrint .wo .hd .ttl h1{margin:0;font-size:15pt;line-height:1.1}
#invPrint .wo .hd .ttl small{display:block;font-size:7.5pt;letter-spacing:.12em;color:#444}
#invPrint .wo .hd .ttl .no{display:inline-block;margin-top:1mm;border:.4mm solid #000;padding:.6mm 2.5mm;font:700 10.5pt 'JetBrains Mono',monospace}
#invPrint .wo .hd .wq{line-height:0;text-align:center}
#invPrint .wo .hd .wq img,#invPrint .wo .hd .wq canvas{width:19mm!important;height:19mm!important;image-rendering:pixelated}
#invPrint .wo .hd .wq i{display:block;font-style:normal;font-size:5.5pt;line-height:1.2;margin-top:.5mm;color:#444}
#invPrint .wo table{width:100%;border-collapse:collapse}
#invPrint .wo th,#invPrint .wo td{border:.3mm solid #000;padding:.9mm 1.5mm;vertical-align:top;text-align:left;color:#000}
#invPrint .wo th{background:#e9e9e9;font-weight:600;font-size:7.8pt;white-space:nowrap}
#invPrint .wo .winfo{margin-top:2.5mm}
#invPrint .wo .winfo th{width:24mm}
#invPrint .wo .winfo td,#invPrint .wo .winfo th{padding:.7mm 1.5mm;line-height:1.25}
#invPrint .wo .winfo .bl{height:4.6mm;display:flex;align-items:center;gap:2mm}
#invPrint .wo .winfo .bl img{height:4.6mm;width:auto;max-width:24mm;object-fit:contain}
#invPrint .wo .sec{margin:2.6mm 0 1mm;font-weight:700;font-size:9.5pt;display:flex;gap:2mm;align-items:baseline}
#invPrint .wo .sec small{font-weight:400;font-size:7.5pt;color:#444}
#invPrint .wo .cl thead{display:table-header-group}
#invPrint .wo .cl tr{break-inside:avoid;page-break-inside:avoid}
#invPrint .wo .cl td{font-size:8pt;line-height:1.3}
#invPrint .wo .cl .n{width:6mm;text-align:center}
#invPrint .wo .cl .it{width:34mm}
#invPrint .wo .cl .q{width:11mm;text-align:center;white-space:nowrap}
#invPrint .wo .cl .st{width:79mm;font-size:7.2pt;line-height:1.45}
#invPrint .wo .cl .chk{width:8mm;text-align:center}
#invPrint .wo .cl .it b{font-weight:600}
#invPrint .wo .cl .it .sub{font-size:7pt;color:#444}
#invPrint .wo .box{display:inline-block;width:2.8mm;height:2.8mm;border:.3mm solid #000;vertical-align:-.45mm;margin-right:.8mm;text-align:center;font-size:7pt;line-height:2.6mm;font-weight:700}
#invPrint .wo .opt{display:inline-block;margin-right:1.5mm;white-space:nowrap}
#invPrint .wo .opt.on{font-weight:700}
#invPrint .wo .wl{display:block;border-bottom:.25mm dotted #666;height:3.8mm}
#invPrint .wo .sn{font:7.3pt 'JetBrains Mono','Prompt',monospace;word-break:break-all}
#invPrint .wo .ad{font-size:7.2pt;color:#222;margin-top:.3mm}
#invPrint .wo .notes .wl{height:5.5mm}
#invPrint .wo .cvt .st{width:52mm}
#invPrint .wo .cvt .it{width:52mm}
#invPrint .wo .pr{display:grid;grid-template-columns:1fr auto 1fr;gap:2mm;align-items:end}
#invPrint .wo .sig{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm;margin-top:3mm;break-inside:avoid;page-break-inside:avoid}
#invPrint .wo .sig>div{border:.3mm solid #000;padding:1.6mm 2.5mm;text-align:center;font-size:8pt}
#invPrint .wo .sig b{display:block;text-align:left;font-size:8.5pt}
#invPrint .wo .sig .ln{border-bottom:.25mm dotted #000;height:7mm;margin:0 2mm 1mm}
#invPrint .wo .ft{display:flex;justify-content:space-between;margin-top:3mm;font-size:6.8pt;color:#555;border-top:.25mm solid #999;padding-top:1mm}
`;

async function printHtml(html){
  let area = $('#invPrint');
  if(!area){ area = document.createElement('div'); area.id = 'invPrint'; document.body.appendChild(area); }
  let st = $('#invPrintCss');
  if(!st){ st = document.createElement('style'); st.id = 'invPrintCss'; document.head.appendChild(st); }
  st.textContent = CSS;
  area.innerHTML = html;
  await Promise.all($$('[data-qr]', area).map(el=>INV.renderQR(el, el.dataset.qr, 120)));
  await Promise.all($$('img', area).map(i=>i.complete && i.naturalWidth ? null : new Promise(r=>{ i.onload = i.onerror = r; setTimeout(r, 4000); })));
  if(document.fonts && document.fonts.ready) await document.fonts.ready;
  // ใบงานยาวเกิน 1 หน้านิดหน่อย → ย่อทั้งแผ่นให้พอดี 1 หน้า (ไม่ต่ำกว่า 78%) · ยาวกว่านั้นปล่อยขึ้นหน้าใหม่ (หัวตารางซ้ำให้)
  area.classList.add('measure');
  const first = area.querySelector('.wo'), mm = first ? first.getBoundingClientRect().width / 194 : 0;
  $$('.wo', area).forEach(w=>{ w.style.zoom = ''; const h = w.getBoundingClientRect().height / mm; if(h > 279 && h < 279 / .78) w.style.zoom = (279 / h).toFixed(3); });
  area.classList.remove('measure');
  document.body.classList.add('inv-printing');
  await new Promise(r=>setTimeout(r, 300));
  window.print();
  setTimeout(()=>document.body.classList.remove('inv-printing'), 500);
}
INV._printHtml = printHtml;

/* ---------- แผ่นฉลาก ---------- */
// ลำดับดวงที่จะพิมพ์: แต่ละกล่องซ้ำ copies ดวง ต่อกันไป
function labelSeq(boxes, copies){ const out = []; boxes.forEach(b=>{ for(let i = 0; i < copies; i++) out.push(b); }); return out; }
function sheetsHtml(m, boxes, { copies=1, start=0 } = {}){
  const seq = labelSeq(boxes, copies);
  const cells = [...Array(start).fill(null), ...seq];
  const pages = [];
  for(let i = 0; i < cells.length; i += PER){
    const pc = cells.slice(i, i + PER);
    pages.push(`<div class="pg"><div class="lsheet">${pc.map(b=>b ? `<div class="cell cut">${INV.labelHtml(m, b, b.location)}</div>` : '<div class="cell"></div>').join('')}</div></div>`);
  }
  return pages.join('');
}
async function printLabels(boxes, opts={}){
  const m = await meta();
  await printHtml(sheetsHtml(m, boxes, opts));
}
INV.printLabels = printLabels;
const sheetCount = (n, copies, start)=>Math.ceil((n * copies + start) / PER);

/* หน้าต่างพิมพ์ฉลาก: รายการกล่อง · จำนวนต่อกล่อง · แตะช่องที่จะเริ่ม (ตัวอย่างแผ่นแรก) */
async function labelDialog(boxes, { title='พิมพ์ฉลาก QR' } = {}){
  const m = await meta();
  boxes = [...boxes];
  let copies = 1, start = 0;
  const s = sheet({ title, body:`
    <div class="sec-title" style="margin-top:0">กล่องที่จะพิมพ์<span class="grow"></span><button class="btn sm" data-add>${ic('plus')} เพิ่มกล่อง</button></div>
    <div class="list" data-l></div>
    <div class="f2" style="margin-top:12px;align-items:end">
      <div class="field"><span>จำนวนต่อกล่อง</span><div class="stepper"><button type="button" data-cm>−</button><input data-c inputmode="numeric" value="1"><button type="button" data-cp>+</button></div></div>
      <div class="small tx2" data-sum></div>
    </div>
    <div class="sec-title">แตะช่องที่จะเริ่มพิมพ์<span class="grow"></span><button class="btn sm ghost" data-reset>เริ่มช่องแรก</button></div>
    <p class="tiny tx2" style="margin:-4px 0 8px">กระดาษ A4 1 แผ่น ได้ ${PER} ดวง (${COLS} × ${ROWS}) มีเส้นประให้ตัด · ถ้าใช้สติกเกอร์ที่เหลือจากครั้งก่อน ให้แตะช่องแรกที่ยังว่าง</p>
    <div class="lprev" data-pv></div>`,
    foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>${ic('print')} พิมพ์</button>` });
  const E = s.el, C = $('[data-c]', E);
  const draw = ()=>{
    $('[data-l]', E).innerHTML = boxes.length ? boxes.map((b, i)=>`<div class="li">${INV.boxTag(m, b)}<span class="main"><span class="t">${esc(b.name || '-')}</span><span class="s">${esc(b.location || '')}</span></span>${boxes.length > 1 ? `<button class="icon-btn" data-rm="${i}" aria-label="เอาออก">${ic('close')}</button>` : ''}</div>`).join('')
      : '<div class="empty small">ยังไม่ได้เลือกกล่อง</div>';
    $$('[data-rm]', E).forEach(x=>x.onclick = ()=>{ boxes.splice(+x.dataset.rm, 1); draw(); });
    const seq = labelSeq(boxes, copies), total = seq.length, pages = sheetCount(boxes.length, copies, start);
    $('[data-sum]', E).innerHTML = total ? `${total} ดวง · ใช้กระดาษ <b>${pages}</b> แผ่น` : '';
    $('[data-pv]', E).innerHTML = `<div class="lgrid">${Array.from({ length:PER }, (_, i)=>{
      const b = i < start ? null : seq[i - start];
      return `<button type="button" data-cell="${i}" class="${i < start ? 'used' : b ? 'fill' : ''}">${i < start ? 'ข้าม' : b ? esc(b.code) : ''}</button>`;
    }).join('')}</div>${pages > 1 ? `<div class="tiny tx2" style="margin-top:6px;text-align:center">+ อีก ${pages - 1} แผ่น</div>` : ''}`;
    $$('[data-cell]', E).forEach(x=>x.onclick = ()=>{ start = +x.dataset.cell; draw(); });
    $('[data-y]', E).disabled = !total;
  };
  const setC = v=>{ copies = Math.max(1, Math.min(PER, Math.round(+v) || 1)); C.value = copies; draw(); };
  $('[data-cm]', E).onclick = ()=>setC(copies - 1);
  $('[data-cp]', E).onclick = ()=>setC(copies + 1);
  C.onchange = ()=>setC(C.value);
  $('[data-reset]', E).onclick = ()=>{ start = 0; draw(); };
  $('[data-add]', E).onclick = async ()=>{
    const r = await INV.pickBox('เพิ่มกล่องที่จะพิมพ์'); if(!r) return;
    if(boxes.some(b=>b.code === r.code)) return toast('มีกล่องนี้แล้ว');
    try{ const d = await INV.api('/inv/boxes/' + encodeURIComponent(r.code)); boxes.push(d.box); draw(); }catch(e){ fail(e); }
  };
  $('[data-n]', E).onclick = ()=>s.close();
  $('[data-y]', E).onclick = async ()=>{ const b = boxes, o = { copies, start }; s.close(); try{ await printLabels(b, o); }catch(e){ fail(e); } };
  draw();
}
INV.labelDialog = labelDialog;

/* เลือกหลายกล่อง (ติ๊ก) แล้วไปหน้าพิมพ์ฉลาก */
async function pickBoxesToPrint(){
  const m = await meta();
  const picked = new Map();
  const s = sheet({ title:'เลือกกล่องที่จะพิมพ์ฉลาก', body:`
    <div class="row nw"><input data-q type="search" placeholder="ค้นหารหัสกล่อง / ชื่อ / สาขา" autocomplete="off"><button class="btn sm" data-all>เลือกทั้งหมด</button></div>
    <div class="list" data-l style="margin-top:8px;max-height:56vh;overflow:auto"><div class="loading">กำลังโหลด…</div></div>`,
    foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y disabled>ถัดไป</button>` });
  const E = s.el, q = $('[data-q]', E), l = $('[data-l]', E);
  let rows = [], t = 0;
  const foot = ()=>{ const y = $('[data-y]', E); y.disabled = !picked.size; y.textContent = picked.size ? `ถัดไป (${picked.size} กล่อง)` : 'ถัดไป'; };
  const paint = ()=>{
    l.innerHTML = rows.length ? rows.map(b=>`<label class="li pk"><input type="checkbox" data-id="${b.id}" ${picked.has(b.id) ? 'checked' : ''}>${INV.boxTag(m, b)}<span class="main"><span class="t">${esc(b.name || '-')}</span><span class="s">${esc(b.location)}</span></span></label>`).join('')
      : '<div class="empty small">ไม่พบกล่อง</div>';
    $$('input[data-id]', l).forEach(x=>x.onchange = ()=>{ const b = rows.find(r=>r.id === +x.dataset.id); if(x.checked) picked.set(b.id, b); else picked.delete(b.id); foot(); });
  };
  const load = async ()=>{
    try{ rows = (await INV.api('/inv/boxes?limit=200' + (q.value.trim() ? '&q=' + encodeURIComponent(q.value.trim()) : ''))).data; paint(); }
    catch(e){ l.innerHTML = `<div class="empty small">${esc(e.message)}</div>`; }
  };
  q.addEventListener('input', ()=>{ clearTimeout(t); t = setTimeout(load, 250); });
  $('[data-all]', E).onclick = ()=>{ const all = rows.length && rows.every(b=>picked.has(b.id)); rows.forEach(b=>all ? picked.delete(b.id) : picked.set(b.id, b)); paint(); foot(); };
  $('[data-n]', E).onclick = ()=>s.close();
  $('[data-y]', E).onclick = ()=>{ const bx = [...picked.values()]; s.close(); labelDialog(bx); };
  load();
}
INV.pickBoxesToPrint = pickBoxesToPrint;

/* ---------- ใบงาน (ฟอร์มช่างออกหน้างาน) ---------- */
// ตัวเลือกสถานะที่พิมพ์เป็นช่องติ๊ก (ย่อให้พอดีบรรทัด) — สถานะอื่นที่บันทึกไว้จะต่อท้ายให้เอง
const ST_OPTS = {
  '':   ['รับคืนแล้ว', 'ยังไม่ได้รับคืน', 'ชำรุด', 'สูญหาย', 'ไม่มีในร้าน'],
  jnet: ['ยกเลิกแล้ว', 'ยังไม่ได้ยกเลิก', 'ต้องดำเนินการยกเลิก', 'ไม่เกี่ยวข้อง'],
  fp:   ['รับคืนแล้ว', 'ส่งคืน HR แล้ว', 'ยังไม่ได้ส่งคืน HR', 'ไม่มีในร้าน'],
  tel:  ['ยกเลิกแล้ว', 'ต้องยกเลิกเบอร์', 'ไม่ต้องยกเลิก'],
};
// คำที่พิมพ์ในช่องติ๊ก (ย่อให้อยู่บรรทัดเดียว) — ค่าที่ใช้เทียบยังเป็นคำเต็ม
const ST_SHORT = { 'รับคืนแล้ว':'รับคืน', 'ยังไม่ได้รับคืน':'ยังไม่ได้รับ', 'ไม่มีในร้าน':'ไม่มี', 'ต้องดำเนินการยกเลิก':'ต้องยกเลิก', 'ยังไม่ได้ส่งคืน HR':'ยังไม่ส่ง HR', 'ส่งคืน HR แล้ว':'ส่ง HR แล้ว', 'ส่งคืนหน่วยงานอื่นแล้ว':'ส่งหน่วยงานอื่น', 'อยู่ระหว่างตรวจสอบ':'กำลังตรวจ' };
const pad2 = n=>String(n).padStart(2, '0');
const thDate = s=>{ if(!s) return ''; const d = new Date(String(s).slice(0,10) + 'T00:00:00'); return isNaN(d) ? String(s) : `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear() + 543}`; };
const nowText = ()=>{ const d = new Date(); return `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear() + 543} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const woUrl = id=>new URL('inventory.html#wo=' + id, location.href).href;

function woHtml(M, D, { filled=true } = {}){
  const w = D.wo, br = brandOf(M, w.brand);
  const spec = Object.fromEntries(M.checklist.map(c=>[c.key, c]));
  const jt = M.job_types.find(j=>j.key === w.job_type) || { name: w.job_type, collect:false };
  const box = on=>`<span class="box">${on ? '✓' : ''}</span>`;
  const line = '<span class="wl"></span>';

  // Convert / Relocation: รายการแจ้งเปลี่ยน (เดิม → ใหม่) แยกเป็นตารางของตัวเองก่อนตารางอุปกรณ์
  const cvSpec = Object.fromEntries((M.cv_checklist || []).map(c=>[c.key, c]));
  const tr = INV.isTransfer ? INV.isTransfer(w, M) : false;
  let cvRows = tr ? D.checklist.filter(c=>cvSpec[c.item_key]) : [];
  if(tr && !cvRows.length) cvRows = (M.cv_checklist || []).map(x=>({ item_key:x.key, item_name:x.name, status:'', pairs:[], note:'' }));
  const cvRowHtml = (c, i)=>{
    const sp = cvSpec[c.item_key] || {}, cur = filled ? (c.status || '') : '';
    const opts = ['เสร็จแล้ว', 'ยังไม่ได้ทำ', 'ไม่เกี่ยวข้อง']; if(cur && !opts.includes(cur)) opts.push(cur);
    const pairs = filled ? (c.pairs || []).filter(x=>x.old || x.new || x.label) : [];
    const blank = sp.old || sp.new ? `<div class="pr"><span class="wl"></span><span>→</span><span class="wl"></span></div>` : line;
    return `<tr><td class="n">${i + 1}</td><td class="it"><b>${esc(c.item_name)}</b>${sp.old ? `<div class="sub">${esc(sp.old)} → ${esc(sp.new || 'ใหม่')}</div>` : ''}</td>
      <td class="st">${opts.map(o=>`<span class="opt${o === cur ? ' on' : ''}">${box(o === cur)}${esc(o)}</span>`).join(' ')}</td>
      <td>${pairs.length ? pairs.map(x=>`<div class="sn">${x.label ? esc(x.label) + ': ' : ''}${esc(x.old || '-')} → <b>${esc(x.new || '-')}</b></div>`).join('') : blank}${filled && c.note ? `<div class="ad">${esc(c.note)}</div>` : ''}</td>
      <td class="chk">${box(false)}</td></tr>`;
  };

  // แถวอุปกรณ์: ใช้รายการจริงของใบงาน · ถ้ายังไม่มีและเป็นงานเก็บของ ใช้รายการมาตรฐาน · งานอื่นเว้นบรรทัดให้เขียน
  let rows = D.checklist.filter(c=>!cvSpec[c.item_key]).map(c=>({ c, sp:(spec[c.item_key] || {}).special || '', ad:(spec[c.item_key] || {}).adapter ?? true }));
  if(!rows.length && jt.collect) rows = M.checklist.map(x=>({ c:{ item_name:x.name, serials:[], qty:0, status:'' }, sp:x.special, ad:x.adapter }));
  const free = !rows.length;

  const rowHtml = ({ c, sp, ad }, i)=>{
    const cur = filled ? (c.status || '') : '';
    const opts = [...(ST_OPTS[sp] || ST_OPTS[''])];
    if(cur && !opts.includes(cur)) opts.push(cur);
    const noQty = sp === 'jnet' || sp === 'tel';
    const a = (c.adapter_info) || {};
    const va = c.adapter_v ? c.adapter_v + 'V' + (c.adapter_a ? ' ' + c.adapter_a + 'A' : '') : '';
    const adTxt = filled ? [va, [a.brand, a.model].filter(Boolean).join(' '), a.plug].filter(Boolean).join(' · ') : '';
    const adSn = filled ? (a.serials || []) : [];
    const sns = filled ? (c.serials || []) : [];
    return `<tr>
      <td class="n">${i + 1}</td>
      <td class="it"><b>${esc(c.item_name)}</b>${filled && c.box_code ? `<div class="sub">กล่อง ${esc(c.box_code)}</div>` : ''}</td>
      <td class="q">${noQty ? '—' : filled && (c.qty || c.expected_qty != null) ? `${c.qty || 0}${c.expected_qty != null ? ' / ' + c.expected_qty : ''}` : '____'}</td>
      <td class="st">${opts.map(o=>`<span class="opt${o === cur ? ' on' : ''}">${box(o === cur)}${esc(ST_SHORT[o] || o)}</span>`).join(' ')}</td>
      <td>${noQty ? (filled && c.note ? esc(c.note) : line)
        : `${sns.length ? `<div class="sn">${sns.map(esc).join(', ')}</div>` : line}${ad ? `<div class="ad">Adapter ${adTxt ? esc(adTxt) : '____V ____A'}${adSn.length ? ` · <span class="sn">${adSn.map(esc).join(', ')}</span>` : ' &nbsp;S/N ___________'}</div>` : ''}${filled && c.note ? `<div class="ad">${esc(c.note)}</div>` : ''}`}</td>
      <td class="chk">${box(false)}</td></tr>`;
  };
  const freeRows = Array.from({ length:14 }, (_, i)=>`<tr><td class="n">${i + 1}</td><td>${line}</td><td class="q"></td><td>${line}</td><td>${line}</td><td class="chk">${box(false)}</td></tr>`).join('');

  const st = M.wo_statuses.find(x=>x.key === w.status);
  return `<div class="pg"><div class="wo">
    <div class="hd">
      <img class="logo" src="${esc(COMPANY.logo)}" alt="">
      <div class="co"><b>${esc(COMPANY.name)}</b><span>${esc(COMPANY.dept)}</span></div>
      <div class="ttl"><h1>ใบงานช่าง IT</h1><small>IT FIELD WORK ORDER</small><span class="no">${esc(w.wo_no)}</span></div>
      <div class="wq"><div data-qr="${esc(woUrl(w.id))}"></div><i>สแกนเปิดใบงาน</i></div>
    </div>
    <table class="winfo">
      <tr><th>แบรนด์</th><td><div class="bl">${br.logo ? `<img src="${esc(br.logo)}" alt="">` : ''}<span>${esc(br.name)}</span></div></td>
          <th>รหัสสาขา</th><td><b class="sn" style="font-size:9pt">${esc(INV.shopCode(w))}</b></td></tr>
      <tr><th>สาขา / สถานที่</th><td colspan="3"><b>${esc(w.shop_name || w.title || '')}</b></td></tr>
      ${tr ? `<tr><th>สาขาเดิม</th><td colspan="3">${w.old_shop_id || w.old_shop_name ? `<b class="sn" style="font-size:9pt">${esc(INV.oldShopCode(w))}</b> ${esc(w.old_shop_name || '')} &nbsp;→&nbsp; <b class="sn" style="font-size:9pt">${esc(INV.shopCode(w))}</b> ${esc(w.shop_name || '')}` : '______________________ → ______________________'}</td></tr>` : ''}
      <tr><th>ประเภทงาน</th><td>${esc(jt.name)}</td><th>สถานะ</th><td>${filled && st ? esc(st.name) : ''}</td></tr>
      <tr><th>วันที่ Set / Open / Close</th><td>${[w.set_date ? 'Set ' + thDate(w.set_date) : '', w.open_date ? 'Open ' + thDate(w.open_date) : '', w.close_date ? 'Close ' + thDate(w.close_date) : ''].filter(Boolean).join(' · ') || '-'}</td>
          <th>ผู้รับผิดชอบ</th><td>${esc(w.owner || '')}</td></tr>
      ${w.title && w.title !== w.shop_name ? `<tr><th>รายละเอียดงาน</th><td colspan="3">${esc(w.title)}</td></tr>` : ''}
      ${w.note ? `<tr><th>หมายเหตุ</th><td colspan="3">${esc(w.note)}</td></tr>` : ''}
      <tr><th>วันที่ปฏิบัติงาน</th><td>____ / ____ / ________</td><th>เวลาเข้า – ออก</th><td>______ : ______ &nbsp;–&nbsp; ______ : ______ น.</td></tr>
    </table>

    ${tr ? `<div class="sec">รายการแจ้งเปลี่ยน${w.job_type === 'relocation' ? ' / ย้ายร้าน' : ' (Convert)'}<small>ติ๊กสถานะ · เขียนค่าเดิม → ใหม่</small></div>
    <table class="cl cvt"><thead><tr><th class="n">#</th><th>รายการ</th><th class="st">สถานะ</th><th>เดิม → ใหม่ · หมายเหตุ</th><th class="chk">ตรวจ</th></tr></thead>
      <tbody>${cvRows.map(cvRowHtml).join('')}</tbody></table>` : ''}
    <div class="sec">${free ? 'รายการงาน / อุปกรณ์' : tr ? 'อุปกรณ์เก็บคืน' : 'รายการตรวจเช็กอุปกรณ์'}<small>${free ? 'เขียนรายการที่ทำ' : 'ติ๊กสถานะ · เขียน S/N ที่ได้รับคืน · ✓ เมื่อตรวจแล้ว'}</small></div>
    <table class="cl">
      <thead><tr><th class="n">#</th><th>${free ? 'รายการ' : 'อุปกรณ์'}</th><th class="q">จำนวน</th><th class="st">${free ? 'ผล / สถานะ' : 'สถานะ'}</th><th>S/N · หมายเหตุ</th><th class="chk">ตรวจ</th></tr></thead>
      <tbody>${free ? freeRows : rows.map(rowHtml).join('')}</tbody>
    </table>
    ${filled && D.boxes.length ? `<div class="sec">กล่องที่จัดเก็บ<small>${D.boxes.length} กล่อง</small></div><div class="sn" style="font-size:8pt">${D.boxes.map(b=>`${esc(b.code)} (${esc(b.location || '')})`).join(' · ')}</div>` : ''}

    <div class="sec">บันทึกการปฏิบัติงาน / ปัญหาที่พบ</div>
    <div class="notes">${line.repeat(3)}</div>

    <div class="sig">
      <div><b>ช่างผู้ปฏิบัติงาน</b><div class="ln"></div>( ...................................... )<br>วันที่ ...... / ...... / ..........</div>
      <div><b>ผู้จัดการร้าน / ผู้ส่งมอบ</b><div class="ln"></div>( ...................................... )<br>วันที่ ...... / ...... / ..........</div>
      <div><b>ผู้ตรวจรับ (IT คลัง)</b><div class="ln"></div>( ...................................... )<br>วันที่ ...... / ...... / ..........</div>
    </div>
    <div class="ft"><span>${esc(w.wo_no)} · ${esc(INV.shopCode(w))} ${esc(w.shop_name || '')}</span><span>พิมพ์ ${nowText()}${INV.actor() ? ' โดย ' + esc(INV.actor()) : ''}</span></div>
  </div></div>`;
}

/* หน้าต่างเลือกรูปแบบการพิมพ์ใบงาน */
async function woPrintDialog(D){
  const M = await meta();
  const nb = D.boxes.length;
  const opts = [
    { k:'wo',  t:'ใบงาน', d:'A4 ฟอร์มให้ช่างกรอก ติ๊กสถานะ เขียน S/N เซ็นชื่อ' },
    { k:'both', t:'ใบงาน + ฉลาก QR', d: nb ? `ใบงาน แล้วต่อด้วยฉลากกล่องของงานนี้ ${nb} กล่อง` : 'งานนี้ยังไม่มีกล่อง', off:!nb },
    { k:'qr',  t:'ฉลาก QR อย่างเดียว', d: nb ? `ฉลากกล่องของงานนี้ ${nb} กล่อง หลายดวงต่อแผ่น` : 'งานนี้ยังไม่มีกล่อง', off:!nb },
  ];
  let mode = 'wo';
  const s = sheet({ title:'พิมพ์ ' + D.wo.wo_no, body:`
    <div class="popt">${opts.map(o=>`<button type="button" data-m="${o.k}" ${o.off ? 'disabled' : ''} class="${o.k === mode ? 'on' : ''}"><b>${esc(o.t)}</b><span>${esc(o.d)}</span></button>`).join('')}</div>
    <label class="small" data-fl style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" data-fill checked style="width:auto"> ใส่ข้อมูลที่บันทึกไว้แล้ว (สถานะ / จำนวน / S/N)</label>
    <p class="tiny tx2" style="margin:4px 0 0 26px">เอาติ๊กออก = ได้ฟอร์มเปล่าให้ช่างเขียนเองที่หน้างาน</p>`,
    foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>${ic('print')} ถัดไป</button>` });
  const E = s.el;
  const paint = ()=>{ $$('[data-m]', E).forEach(x=>x.classList.toggle('on', x.dataset.m === mode)); $('[data-fl]', E).style.opacity = mode === 'qr' ? .4 : 1; $('[data-y]', E).innerHTML = `${ic('print')} ${mode === 'wo' ? 'พิมพ์' : 'ถัดไป'}`; };
  $$('[data-m]', E).forEach(x=>x.onclick = ()=>{ mode = x.dataset.m; paint(); });
  $('[data-n]', E).onclick = ()=>s.close();
  $('[data-y]', E).onclick = async ()=>{
    const filled = $('[data-fill]', E).checked;
    s.close();
    try{
      if(mode === 'qr') return labelDialog(D.boxes, { title:'ฉลาก QR · ' + D.wo.wo_no });
      if(mode === 'wo') return await printHtml(woHtml(M, D, { filled }));
      // ใบงาน + ฉลาก: ฉลากต่อหน้าใหม่ 1 ดวงต่อกล่อง เริ่มช่องแรก
      await printHtml(woHtml(M, D, { filled }) + sheetsHtml(M, D.boxes, { copies:1, start:0 }));
    }catch(e){ fail(e); }
  };
  paint();
}
INV.woPrintDialog = woPrintDialog;
})();
