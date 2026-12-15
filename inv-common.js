/* ============================================================
   inv-common.js — ฟังก์ชันกลางของระบบคลังอุปกรณ์ IT
   ------------------------------------------------------------
   INV.api()        เรียก API (/inv/...) ที่เซิร์ฟเวอร์เดียวกับระบบรถ
   INV.meta()       แบรนด์ / รายชื่อทีม / ห้อง / ประเภทงาน / Checklist (โหลดครั้งเดียว)
   INV.sheet()      หน้าต่างเลื่อนขึ้นจากด้านล่าง (มือถือ) / กลางจอ (คอม)
   INV.needActor()  ชื่อผู้ทำรายการ (จำไว้ในเครื่อง) — ทุกการบันทึกต้องมี
   INV.snInput()    กรอก S/N: พิมพ์ / สแกน Barcode-QR / ถ่ายรูปอ่านตัวอักษร (OCR) / ประกอบจากหลายแหล่ง
   INV.scanCode()   เปิดกล้องสแกน QR / Barcode
   INV.printLabels() พิมพ์ฉลากกล่อง QR
   ไลบรารีภายนอกโหลดเมื่อจำเป็นเท่านั้น และปักเวอร์ชันไว้
   ============================================================ */
(function(){
'use strict';
const API = 'https://vehiclelog.mobile1234.site';
const LIB = {
  qrcode: 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  scanner: 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
  ocr: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
};
const LS = {
  get(k, d){ try{ const v = localStorage.getItem('inv:'+k); return v === null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('inv:'+k, JSON.stringify(v)); }catch(e){} },
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (s, el=document) => el.querySelector(s);
const $$ = (s, el=document) => [...el.querySelectorAll(s)];

/* ---------- ไอคอน (เส้น ขาว-ดำ) ---------- */
const P = {
  box:'<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  qr:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  img:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8 8"/>',
  bar:'<path d="M4 6v12M7 6v12M10 6v12M14 6v12M16 6v12M20 6v12"/>',
  move:'<path d="M5 12h14M15 8l4 4-4 4M9 8 5 12l4 4"/>',
  in:'<path d="M12 4v11M8 11l4 4 4-4M4 19h16"/>',
  out:'<path d="M12 15V4M8 8l4-4 4 4M4 19h16"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  alert:'<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
  check:'<path d="m5 12 4.5 4.5L19 7"/>',
  doc:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  layer:'<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  sn:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4M10 10v4M13 10v4M17 10h.01M17 14h.01"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13 7 4 4"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  print:'<path d="M7 9V3h10v6M7 17H4V9h16v8h-3"/><rect x="7" y="14" width="10" height="7"/>',
  hand:'<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V12M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 7-6.5 7S5 18.5 4 16l-1.5-3.5a1.5 1.5 0 0 1 2.6-1.4L8 14"/>',
  back:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  close:'<path d="M6 6l12 12M18 6 6 18"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  map:'<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  board:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  download:'<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4 19h16"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  stack:'<rect x="5" y="15" width="14" height="5" rx="1"/><rect x="6" y="9.5" width="12" height="5" rx="1"/><rect x="7" y="4" width="10" height="5" rx="1"/>',
  chev:'<path d="m9 6 6 6-6 6"/>',
};
const ic = (n, cls='') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]||''}</svg>`;

/* ---------- เรียก API ---------- */
async function api(path, opt={}){
  const init = { method: opt.method || (opt.body ? 'POST' : 'GET'), headers: {} };
  if(opt.body !== undefined){ init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opt.body); }
  let r;
  try{ r = await fetch(API + path, init); }
  catch(e){ throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (ตรวจสอบอินเทอร์เน็ต)'); }
  let data = null;
  try{ data = await r.json(); }catch(e){}
  if(!r.ok || (data && data.ok === false)){
    let msg = data && (data.detail || data.error);
    const err = new Error(typeof msg === 'string' ? msg : (msg && msg.message) || (Array.isArray(msg) ? 'ข้อมูลไม่ครบหรือไม่ถูกต้อง' : `ผิดพลาด (${r.status})`));
    err.status = r.status; err.data = msg;
    throw err;
  }
  return data;
}
let metaP = null;
function meta(force){
  if(!metaP || force) metaP = api('/inv/meta').catch(e=>{ metaP = null; throw e; });
  return metaP;
}
function brandOf(m, code){ return (m.brands||[]).find(b=>b.code===code) || { code, name: code || '-', color:'#999999' }; }
function brandHtml(m, code, withName){
  const b = brandOf(m, code);
  return `<span class="brand"><i style="background:${esc(b.color)}"></i>${esc(b.code)}${withName ? ' · <span class="tx2" style="font-weight:400">'+esc(b.name)+'</span>' : ''}</span>`;
}
function boxChip(m, box){ const b = brandOf(m, box.brand); return `<button type="button" class="boxchip" style="--b:${esc(b.color)}" data-box="${esc(box.code)}">${esc(box.code)}</button>`; }
// แบบไม่กดได้ (ใช้ในปุ่มที่กดได้ทั้งแถวอยู่แล้ว เพราะปุ่มซ้อนปุ่มไม่ได้)
function boxTag(m, box){ const b = brandOf(m, box.brand); return `<span class="boxchip" style="--b:${esc(b.color)};cursor:inherit">${esc(box.code)}</span>`; }
function label(list, key){ const x = (list||[]).find(o=>o.key===key); return x ? x.name : (key || '-'); }

/* ---------- วันที่ ---------- */
function fmtDate(s, withTime){
  if(!s) return '-';
  const d = new Date(String(s).replace(' ', 'T'));
  if(isNaN(d)) return s;
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth()+1)}/${d.getFullYear()}` + (withTime && String(s).length > 10 ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : '');
}
function today(){ const d = new Date(); return d.toISOString().slice(0,10); }

/* ---------- toast ---------- */
function toast(msg, kind=''){
  let box = $('.toasts');
  if(!box){ box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('aria-live','polite'); document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; box.appendChild(t);
  setTimeout(()=>{ t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(()=>t.remove(), 320); }, kind === 'bad' ? 4800 : 2600);
}
function fail(e){ console.error(e); toast(e && e.message ? e.message : String(e), 'bad'); }

/* ---------- sheet ---------- */
const stack = [];
function sheet({ title='', body='', foot='', wide=false, onClose=null } = {}){
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="sheet${wide?' wide':''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-handle"></div>
    <div class="sheet-title"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-x aria-label="ปิด">${ic('close')}</button></div>
    <div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}</div>`;
  document.body.appendChild(ov);
  const api_ = { el: ov, body: $('.sheet-body', ov), foot: $('.sheet-foot', ov),
    setTitle(t){ $('.sheet-title h2', ov).textContent = t; },
    close(){
      if(api_.closed) return; api_.closed = true;
      const i = stack.indexOf(api_); if(i >= 0) stack.splice(i, 1);
      ov.classList.remove('open');
      setTimeout(()=>ov.remove(), 380);
      if(!stack.length) document.documentElement.style.overflow = '';
      if(onClose) onClose();
    } };
  ov.addEventListener('click', e=>{ if(e.target === ov) api_.close(); });
  $('[data-x]', ov).onclick = ()=>api_.close();
  stack.push(api_);
  document.documentElement.style.overflow = 'hidden';
  requestAnimationFrame(()=>requestAnimationFrame(()=>ov.classList.add('open')));
  return api_;
}
document.addEventListener('keydown', e=>{ if(e.key === 'Escape' && stack.length) stack[stack.length-1].close(); });

function confirmBox(msg, okText='ยืนยัน', danger=false){
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title:'ยืนยัน', body:`<p style="margin:0">${esc(msg)}</p>`,
      foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn ${danger?'danger':'pri'}" data-y>${esc(okText)}</button>`,
      onClose(){ if(!done) res(false); } });
    $('[data-n]', s.el).onclick = ()=>s.close();
    $('[data-y]', s.el).onclick = ()=>{ done = true; res(true); s.close(); };
  });
}
function promptBox(title, { value='', placeholder='', hint='', okText='ตกลง', multiline=false } = {}){
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title, body:`<div class="field">${multiline ? `<textarea data-v placeholder="${esc(placeholder)}">${esc(value)}</textarea>` : `<input data-v value="${esc(value)}" placeholder="${esc(placeholder)}">`}${hint?`<div class="hint">${esc(hint)}</div>`:''}</div>`,
      foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>${esc(okText)}</button>`,
      onClose(){ if(!done) res(null); } });
    const inp = $('[data-v]', s.el); setTimeout(()=>inp.focus(), 350);
    const ok = ()=>{ done = true; res(inp.value.trim()); s.close(); };
    $('[data-n]', s.el).onclick = ()=>s.close();
    $('[data-y]', s.el).onclick = ok;
    if(!multiline) inp.addEventListener('keydown', e=>{ if(e.key === 'Enter') ok(); });
  });
}

/* ---------- ผู้ทำรายการ ---------- */
function actor(){ return LS.get('actor', ''); }
function setActor(n){ LS.set('actor', n); $$('.actor-chip').forEach(renderActorChip); document.dispatchEvent(new CustomEvent('inv:actor', { detail:n })); }
function renderActorChip(el){
  const a = actor();
  el.className = 'actor-chip' + (a ? '' : ' none');
  el.innerHTML = `${ic('user')}<span>${a ? 'ผู้ทำ: <b>'+esc(a)+'</b>' : 'เลือกชื่อผู้ทำรายการ'}</span>`;
}
function mountActorChip(el){ renderActorChip(el); el.onclick = async ()=>{ const n = await pickPerson('ใครเป็นคนทำรายการ', actor()); if(n) setActor(n); }; }
async function pickPerson(title, current='', { allowOther=true } = {}){
  const m = await meta();
  const people = (m.people||[]).filter(p=>p.active);
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title, body:`<div class="seg" data-list>${people.map(p=>`<button type="button" data-n="${esc(p.name)}" class="${p.name===current?'on':''}">${esc(p.name)}</button>`).join('')}</div>
      ${allowOther?`<div class="field" style="margin-top:14px"><span>ระบุชื่ออื่น</span><div class="row nw"><input data-o placeholder="เช่น P'Say, ช่างภายนอก"><button class="btn" data-add>ใช้ชื่อนี้</button></div>
      <label class="small tx2" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" data-save style="width:auto"> เพิ่มเข้ารายชื่อทีมด้วย</label></div>`:''}`,
      onClose(){ if(!done) res(null); } });
    $$('[data-n]', s.el).forEach(b=>b.onclick = ()=>{ done = true; res(b.dataset.n); s.close(); });
    const add = $('[data-add]', s.el);
    if(add) add.onclick = async ()=>{
      const n = $('[data-o]', s.el).value.trim(); if(!n) return;
      if($('[data-save]', s.el).checked){ try{ await api('/inv/people', { body:{ name:n } }); await meta(true); }catch(e){ fail(e); } }
      done = true; res(n); s.close();
    };
  });
}
async function needActor(){
  let a = actor();
  if(a) return a;
  a = await pickPerson('ใครเป็นคนทำรายการ (เลือกครั้งเดียว ระบบจำไว้)');
  if(!a) throw new Error('กรุณาเลือกชื่อผู้ทำรายการก่อน');
  setActor(a); return a;
}

/* ---------- โหลดไลบรารีเมื่อจำเป็น ---------- */
const loaded = {};
function loadScript(key){
  if(loaded[key]) return loaded[key];
  loaded[key] = new Promise((res, rej)=>{
    const s = document.createElement('script'); s.src = LIB[key]; s.async = true;
    s.onload = res; s.onerror = ()=>{ loaded[key] = null; rej(new Error('โหลดเครื่องมือไม่สำเร็จ (ต้องต่ออินเทอร์เน็ต)')); };
    document.head.appendChild(s);
  });
  return loaded[key];
}

/* ---------- รูปภาพ ---------- */
function pickFile({ capture=false, accept='image/*', multiple=false } = {}){
  return new Promise(res=>{
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; if(multiple) i.multiple = true;
    if(capture) i.setAttribute('capture', 'environment');
    i.onchange = ()=>res(multiple ? [...i.files] : (i.files[0] || null));
    i.click();
  });
}
function fileToJpeg(file, max=1600, q=0.82){
  return new Promise((res, rej)=>{
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = ()=>{
      const k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width*k); c.height = Math.round(im.height*k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', q));
    };
    im.onerror = ()=>{ URL.revokeObjectURL(url); rej(new Error('เปิดรูปไม่ได้')); };
    im.src = url;
  });
}
async function uploadFile(file){
  const dataUrl = await fileToJpeg(file);
  const r = await api('/uploads', { body:{ image: dataUrl } });
  return r.url;
}
const photoUrl = u => !u ? '' : (/^https?:/.test(u) ? u : API + u);
function viewPhoto(u){ sheet({ title:'รูปภาพ', wide:true, body:`<img src="${esc(photoUrl(u))}" style="width:100%;border-radius:10px" alt="">` }); }

/* ---------- สแกน QR / Barcode ---------- */
// qrOnly = true: สแกนเฉพาะ QR (ใช้กับฉลากกล่อง) เร็วและแม่นกว่าเปิดทุกชนิดบาร์โค้ด
async function scanCode({ title='สแกน QR / Barcode', hint='', qrOnly=false } = {}){
  await loadScript('scanner');
  return new Promise(res=>{
    let done = false, closed = false, scanner = null;
    const id = 'rd' + Math.random().toString(36).slice(2, 8);
    const s = sheet({ title, body:`<div id="${id}" class="reader"></div>
      <p class="small tx2" style="text-align:center">${esc(hint || (qrOnly ? 'เล็ง QR ให้อยู่ในกรอบ ห่างประมาณ 15–25 ซม. ระบบอ่านให้อัตโนมัติ' : 'เล็งกล้องไปที่ QR หรือบาร์โค้ด ระบบอ่านให้อัตโนมัติ'))}</p>
      <div class="row" style="justify-content:center"><button class="btn" data-cam>${ic('cam')} ถ่ายรูป QR</button><button class="btn" data-file>${ic('img')} เลือกรูป</button><button class="btn" data-type>${ic('edit')} พิมพ์รหัส</button></div>
      <p class="small mute" data-msg style="text-align:center">ถ้ากล้องสดอ่านไม่ติด กด "ถ่ายรูป QR" (ใช้กล้องปกติของมือถือ โฟกัสชัดกว่า)</p>`,
      onClose(){ closed = true; stop(); if(!done) res(null); } });
    const msg = t=>{ $('[data-msg]', s.el).textContent = t; };
    const stop = ()=>{ if(scanner){ try{ scanner.stop().catch(()=>{}); }catch(e){} scanner = null; } };
    const ok = txt=>{ if(done) return; done = true; stop(); res(String(txt).trim()); s.close(); };
    const F = window.Html5QrcodeSupportedFormats || {};
    const formats = (qrOnly ? ['QR_CODE'] : ['QR_CODE','CODE_128','CODE_39','CODE_93','EAN_13','EAN_8','UPC_A','UPC_E','ITF','DATA_MATRIX','CODABAR']).map(k=>F[k]).filter(v=>v !== undefined);
    // ใช้ตัวอ่านของเบราว์เซอร์เอง (BarcodeDetector) ถ้ามี — Android Chrome อ่านได้ไวและแม่นกว่ามาก
    const opts = { formatsToSupport: formats, verbose:false, experimentalFeatures:{ useBarCodeDetectorIfSupported:true } };
    const qrbox = qrOnly ? (w,h)=>{ const n = Math.floor(Math.min(w, h) * 0.8); return { width:n, height:n }; }
                         : (w,h)=>({ width:Math.min(w*0.86, 420), height:Math.min(h*0.6, 240) });
    // ขอภาพกล้องความละเอียดสูง (ค่าเริ่มต้นมักได้แค่ 640×480 ทำให้ QR เล็ก ๆ อ่านไม่ติด) ถ้าเครื่องไม่รองรับ ลองแบบปกติอีกครั้ง
    const tries = [
      { fps:15, qrbox, videoConstraints:{ facingMode:{ ideal:'environment' }, width:{ ideal:1920 }, height:{ ideal:1080 } } },
      { fps:15, qrbox },
    ];
    (async ()=>{
      for(const cfg of tries){
        if(done || closed) return;
        try{
          scanner = new Html5Qrcode(id, opts);
          await scanner.start({ facingMode:'environment' }, cfg, ok, ()=>{});
          if(done || closed) stop();   // ปิดหน้าต่างไประหว่างเปิดกล้อง
          return;
        }catch(e){ try{ scanner && scanner.clear(); }catch(x){} scanner = null; }
      }
      if(!done && !closed) msg('เปิดกล้องสดไม่ได้ (ต้องอนุญาตกล้อง และเปิดเว็บผ่าน https) ใช้ปุ่ม "ถ่ายรูป QR" แทนได้');
    })();
    const fromFile = async (f)=>{
      if(!f) return;
      stop(); msg('กำลังอ่าน QR จากรูป…');
      const dec = new Html5Qrcode(id + 'f', opts);
      try{ ok(await dec.scanFile(f, false)); return; }catch(e){}
      try{ ok(await dec.scanFile(await shrinkImage(f, 1400), false)); return; }catch(e){}   // รูปใหญ่มากบางทีอ่านไม่ติด ลองย่อแล้วอ่านซ้ำ
      msg('อ่าน QR จากรูปนี้ไม่ได้ ลองถ่ายใหม่ให้ QR เต็มประมาณครึ่งภาพ ไม่เบลอ ไม่สะท้อนแสง');
    };
    $('[data-cam]', s.el).onclick = async ()=>fromFile(await pickFile({ capture:true }));
    $('[data-file]', s.el).onclick = async ()=>fromFile(await pickFile());
    const hidden = document.createElement('div'); hidden.id = id + 'f'; hidden.style.display = 'none'; s.body.appendChild(hidden);
    $('[data-type]', s.el).onclick = async ()=>{ const v = await promptBox('พิมพ์รหัส', { placeholder:'เช่น GD-0012-0001' }); if(v) ok(v); };
  });
}
// ย่อรูปให้ด้านยาวไม่เกิน max px (คืนเป็น File) — ใช้ช่วยอ่าน QR จากรูปขนาดใหญ่
async function shrinkImage(file, max){
  const url = URL.createObjectURL(file);
  try{
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r=>c.toBlob(r, 'image/jpeg', 0.92));
    return new File([blob], 'qr.jpg', { type:'image/jpeg' });
  }finally{ URL.revokeObjectURL(url); }
}

/* ---------- OCR อ่านตัวอักษรจากรูป ---------- */
let ocrWorker = null;
async function ocrImage(file, onStatus){
  await loadScript('ocr');
  if(!ocrWorker){
    onStatus && onStatus('กำลังเตรียมตัวอ่านตัวอักษร (ครั้งแรกใช้เวลาสักครู่)…');
    ocrWorker = await Tesseract.createWorker('eng');
  }
  onStatus && onStatus('กำลังอ่านตัวอักษรจากรูป…');
  const { data } = await ocrWorker.recognize(file);
  return data;
}
// ดึงข้อความที่น่าจะเป็น S/N จากผล OCR (ไม่แก้/ไม่เดาตัวอักษรให้ — แค่ตัดคำว่า S/N ออก)
function snCandidates(data){
  const out = [], seen = new Set();
  const lines = (data.lines && data.lines.length ? data.lines : String(data.text||'').split('\n').map(t=>({ text:t, confidence:data.confidence })));
  for(const ln of lines){
    const raw = String(ln.text||'').trim(); if(!raw) continue;
    const hasLabel = /(S\s*\/?\s*N|SERIAL|SER\.?\s*NO)/i.test(raw);
    const cleaned = raw.replace(/(S\s*\/\s*N|SERIAL\s*(NO\.?|NUMBER)?|SER\.?\s*NO\.?|S\s*N)\s*[:.#-]?\s*/ig, ' ');
    for(const tok of cleaned.split(/[\s,;|]+/)){
      const t = tok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').toUpperCase();
      if(t.length < 5 || !/[0-9]/.test(t) || seen.has(t)) continue;
      seen.add(t);
      out.push({ text:t, conf: Math.round(ln.confidence || 0), label: hasLabel, line: raw });
    }
  }
  out.sort((a,b)=> (b.label - a.label) || (b.conf - a.conf));
  return out;
}

/* ---------- ประกอบ S/N จากหลายแหล่ง (บาร์โค้ดขาด/รูปไม่ชัด) ---------- */
function snMerge(values){
  const v = values.map(s=>String(s||'').toUpperCase().replace(/\s/g,'')).filter(Boolean);
  const L = Math.max(0, ...v.map(s=>s.length));
  const pos = [];
  for(let k=0;k<L;k++){ const cnt = {}; v.forEach(s=>{ const c = s[k]; if(c && c !== '?' && c !== '*') cnt[c] = (cnt[c]||0) + 1; }); pos.push(cnt); }
  let c = [{ s:'', v:0, d:[] }];
  pos.forEach((p,k)=>{
    const ks = Object.keys(p); const opts = ks.length ? ks : ['?'];
    c = c.flatMap(x=>opts.map(o=>({ s:x.s+o, v:x.v+(p[o]||0), d: ks.length>1 ? [...x.d, k] : x.d }))).sort((a,b)=>b.v-a.v).slice(0, 8);
  });
  return { pos, cands: L ? c : [], unknown: pos.some(p=>!Object.keys(p).length) };
}

/* ---------- ช่องกรอก S/N ----------
   คืนค่า { serial, source, image } หรือ null — ผู้ใช้ต้องกดยืนยันเองทุกครั้ง ระบบไม่เติมตัวอักษรที่อ่านไม่ออก */
function snInput({ title='Serial Number (S/N)', value='', itemName='' } = {}){
  return new Promise(res=>{
    let done = false, evidence = '', source = value ? 'type' : '';
    const s = sheet({ title: itemName ? `S/N · ${itemName}` : title, body:`
      <div class="field"><span>S/N</span><input data-sn class="mono" value="${esc(value)}" placeholder="พิมพ์ หรือใช้ปุ่มด้านล่าง" autocomplete="off" autocapitalize="characters" spellcheck="false"></div>
      <div class="grid g3" style="grid-template-columns:repeat(2,1fr)">
        <button class="btn" data-m="scan">${ic('bar')} สแกน Barcode / QR</button>
        <button class="btn" data-m="cam">${ic('cam')} ถ่ายรูปอ่าน S/N</button>
        <button class="btn" data-m="gal">${ic('img')} เลือกรูปจากเครื่อง</button>
        <button class="btn" data-m="merge">${ic('layer')} ประกอบจากหลายแหล่ง</button>
      </div>
      <div data-out style="margin-top:10px"></div>
      <div data-dup></div>
      <p class="tiny mute" style="margin-top:10px">ผล OCR/บาร์โค้ดเป็นแค่ตัวช่วย ตรวจกับฉลากจริงก่อนกดยืนยันเสมอ · รูปที่ใช้อ่านจะเก็บไว้เป็นหลักฐาน</p>`,
      foot:`<button class="btn" data-clear>ไม่มี S/N / ล้าง</button><button class="btn pri" data-ok>ยืนยัน S/N</button>`,
      onClose(){ if(!done) res(null); } });
    const inp = $('[data-sn]', s.el), out = $('[data-out]', s.el), dup = $('[data-dup]', s.el);
    let dupT = 0;
    const checkDup = ()=>{
      clearTimeout(dupT);
      const v = inp.value.trim().toUpperCase();
      if(v.length < 3 || v === String(value).toUpperCase()){ dup.innerHTML = ''; return; }
      dupT = setTimeout(async ()=>{
        try{
          const r = await api('/inv/sn/' + encodeURIComponent(v));
          dup.innerHTML = r.matches.length ? `<div class="warn">${ic('alert')}<div><b>S/N นี้มีในระบบแล้ว ${r.matches.length} รายการ</b>${r.matches.map(x=>`<div class="small">${esc(x.name)} · ${esc(x.box_code||'')} · ${esc(x.location||'')} · ${esc(x.status||'')}${x.created_at?' · ลงทะเบียน '+esc(fmtDate(x.created_at)):''}</div>`).join('')}<div class="small">ตรวจสอบก่อนบันทึก ถ้าเป็นเครื่องเดียวกันไม่ต้องเพิ่มซ้ำ</div></div></div>` : '';
        }catch(e){ dup.innerHTML = ''; }
      }, 400);
    };
    inp.addEventListener('input', ()=>{ source = 'type'; checkDup(); });
    const setVal = (v, src)=>{ inp.value = v; source = src; checkDup(); };
    const runOcr = async (file)=>{
      if(!file) return;
      out.innerHTML = `<div class="loading" data-st>กำลังเตรียม…</div>`;
      try{
        evidence = await uploadFile(file).catch(()=>'');
        const data = await ocrImage(file, t=>{ const st = $('[data-st]', out); if(st) st.textContent = t; });
        const c = snCandidates(data);
        out.innerHTML = c.length ? `<div class="small tx2" style="margin-bottom:6px">ข้อความที่อ่านได้ (แตะเพื่อเลือก) · % = ความมั่นใจของ OCR</div>` +
          c.slice(0, 10).map(x=>`<div class="cand"><span class="code" style="font-size:16px">${esc(x.text)}</span><span class="pill ${x.conf>=80?'ok':x.conf>=60?'wait':'bad'}">${x.conf}%</span>${x.label?'<span class="tag">อยู่หลังคำว่า S/N</span>':''}<button class="btn sm" style="margin-left:auto" data-pick="${esc(x.text)}">ใช้ค่านี้</button></div>`).join('')
          + `<div class="small mute" style="margin-top:6px">ข้อความทั้งหมด: <span class="mono">${esc(String(data.text||'').trim().slice(0,300))}</span></div>`
          : `<div class="warn">${ic('alert')}<span>ไม่พบข้อความที่เป็น S/N ลองถ่ายใกล้ขึ้น ให้แสงพอและตัวหนังสือตรง หรือสแกนบาร์โค้ดแทน</span></div>`;
        $$('[data-pick]', out).forEach(b=>b.onclick = ()=>setVal(b.dataset.pick, 'ocr'));
      }catch(e){ out.innerHTML = `<div class="warn">${ic('alert')}<span>${esc(e.message)}</span></div>`; }
    };
    $$('[data-m]', s.el).forEach(b=>b.onclick = async ()=>{
      const m = b.dataset.m;
      if(m === 'scan'){ const v = await scanCode({ title:'สแกนบาร์โค้ด S/N' }); if(v) setVal(v.toUpperCase(), 'barcode'); }
      else if(m === 'cam') runOcr(await pickFile({ capture:true }));
      else if(m === 'gal') runOcr(await pickFile());
      else if(m === 'merge'){ const v = await snMergeTool(inp.value); if(v) setVal(v, 'merge'); }
    });
    $('[data-clear]', s.el).onclick = ()=>{ done = true; res({ serial:'', source:'', image:'' }); s.close(); };
    $('[data-ok]', s.el).onclick = ()=>{
      const v = inp.value.trim().toUpperCase();
      if(v.includes('?')){ toast('ยังมีตัวที่อ่านไม่ออก (?) แก้ให้ครบก่อน', 'bad'); return; }
      done = true; res({ serial:v, source: v ? (source || 'type') : '', image: evidence }); s.close();
    };
    setTimeout(()=>inp.focus(), 350);
  });
}
function snMergeTool(start=''){
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title:'ประกอบ S/N จากหลายแหล่ง', body:`
      <p class="small tx2" style="margin-top:0">ใส่ค่าที่อ่านได้จากแต่ละรูป/บาร์โค้ด ใช้ <span class="code">?</span> แทนตัวที่อ่านไม่ออก ระบบเทียบทีละตำแหน่ง ตัวที่ไม่มีหลักฐานจะไม่ถูกเดาให้</p>
      <div data-rows></div>
      <div class="row"><button class="btn sm" data-add>${ic('plus')} เพิ่มแหล่ง</button><button class="btn sm" data-scan>${ic('bar')} เพิ่มจากการสแกน</button></div>
      <div class="chars" data-chars></div><div data-cands></div>`,
      onClose(){ if(!done) res(null); } });
    const rows = $('[data-rows]', s.el);
    const addRow = (v='')=>{ const d = document.createElement('div'); d.className = 'field'; d.innerHTML = `<input class="mono" value="${esc(v)}" placeholder="เช่น ABC12?45?89" autocapitalize="characters" spellcheck="false">`; rows.appendChild(d); $('input', d).addEventListener('input', calc); };
    const calc = ()=>{
      const r = snMerge($$('input', rows).map(i=>i.value));
      $('[data-chars]', s.el).innerHTML = r.pos.map(c=>{ const ks = Object.keys(c); return ks.length===1 ? `<div class="ch">${esc(ks[0])}<small>${c[ks[0]]}</small></div>` : ks.length ? `<div class="ch cf">${ks.map(esc).join('/')}<small>ขัดกัน</small></div>` : `<div class="ch uk">?<small>ไม่รู้</small></div>`; }).join('');
      $('[data-cands]', s.el).innerHTML = r.cands.map((x,i)=>`<div class="cand"><span class="small mute">ตัวเลือก ${i+1}</span><span class="code" style="font-size:16px">${[...x.s].map((ch,k)=>x.d.includes(k)?`<mark>${esc(ch)}</mark>`:esc(ch)).join('')}</span><span class="small mute">หลักฐาน ${x.v} จุด</span>${r.unknown?'':`<button class="btn sm" style="margin-left:auto" data-ok="${esc(x.s)}">เลือกตัวนี้</button>`}</div>`).join('')
        + (r.unknown ? `<div class="warn">${ic('alert')}<span>ยังมีตำแหน่งที่ไม่มีหลักฐาน ถ่ายรูปเพิ่มหรือดูฉลากจริงแล้วพิมพ์ให้ครบ ระบบจะไม่เติมให้</span></div>` : '')
        + (r.cands.some(x=>x.d.length) ? `<p class="tiny mute">ตัวที่ไฮไลต์ = แหล่งข้อมูลอ่านไม่ตรงกัน ดูของจริงแล้วเลือกเอง</p>` : '');
      $$('[data-ok]', s.el).forEach(b=>b.onclick = ()=>{ done = true; res(b.dataset.ok); s.close(); });
    };
    addRow(start); addRow(''); addRow('');
    $('[data-add]', s.el).onclick = ()=>addRow('');
    $('[data-scan]', s.el).onclick = async ()=>{ const v = await scanCode({ title:'สแกนบาร์โค้ด (บางส่วนก็ได้)' }); if(v){ addRow(v.toUpperCase()); calc(); } };
    calc();
  });
}

/* ---------- QR + ฉลาก ---------- */
function boxUrl(code){ return new URL('inventory.html#box=' + encodeURIComponent(code), location.href).href; }
// QR บนฉลากเก็บแค่ "รหัสกล่อง" (เช่น GD-0012-0501) ไม่ใช่ลิงก์ยาว → จุดใหญ่ อ่านติดง่ายแม้ปริ้นเล็กหรือภาพเบลอ
// (ทดสอบแล้ว: ลิงก์ยาวเป็น QR รุ่น 5 จุด 37×37 อ่านไม่ได้เมื่อภาพเล็ก/เบลอ ส่วนรหัสอย่างเดียวจุดน้อยกว่าครึ่ง อ่านติด)
// ฉลากเก่าที่เป็นลิงก์ยังสแกนได้ (codeFromScan แยกรหัสออกจากลิงก์ให้)
function qrText(code){ return String(code); }
// วาดที่ความละเอียดสูง (4 เท่า) แล้วย่อแสดง → ขอบจุดคม ปริ้นออกมาไม่เบลอ
async function renderQR(el, text, size=96){
  el.innerHTML = '';
  try{
    await loadScript('qrcode');
    new QRCode(el, { text, width:size * 4, height:size * 4, correctLevel: QRCode.CorrectLevel.M });
    $$('img,canvas', el).forEach(x=>{ x.style.width = size + 'px'; x.style.height = size + 'px'; x.style.imageRendering = 'pixelated'; });
  }
  catch(e){ el.innerHTML = `<div style="width:${size}px;height:${size}px;border:1px dashed #999;display:grid;place-items:center;font-size:11px">QR</div>`; }
}
function labelHtml(m, box, loc){
  const b = brandOf(m, box.brand);
  return `<div class="label"><div class="t"><span>IT INVENTORY</span><span style="color:${esc(b.color)}">■ ${esc(b.name)}</span></div>
    <div class="qrq" data-qr="${esc(box.code)}"></div><div><div class="id" style="--n:${String(box.code||'').length || 1}">${esc(box.code)}</div><div class="ln">${esc(box.name||'')}${box.name?'<br>':''}${esc(loc||'')}</div>
    <div class="how">สแกนที่ เมนู ☰ › คลังอุปกรณ์ IT › ติดตามกล่อง</div></div></div>`;
}
async function printLabels(boxes, scale=1){
  const m = await meta();
  let area = $('#invPrint');
  if(!area){ area = document.createElement('div'); area.id = 'invPrint'; document.body.appendChild(area);
    const st = document.createElement('style');
    // QR บนกระดาษ 32 มม. + ขอบขาวรอบ QR ≥ 4 มม. (quiet zone) — เล็กกว่านี้กล้องมือถืออ่านยาก
    st.textContent = `#invPrint{display:none}@media print{@page{margin:8mm}body.inv-printing>*:not(#invPrint){display:none!important}body.inv-printing #invPrint{display:flex!important;flex-wrap:wrap;gap:6mm;padding:0}
      #invPrint .label{break-inside:avoid;page-break-inside:avoid;width:92mm;max-width:none;grid-template-columns:40mm 1fr;padding:3mm;gap:3mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      /* ช่องข้อความกว้างราว 42 มม. ตัว mono กว้าง 0.6em → ย่อรหัสยาว (เช่น GD-HQ9999-0001) ให้อยู่ในกรอบ */
      #invPrint .qrq{padding:4mm;background:#fff}#invPrint .qrq img,#invPrint .qrq canvas{width:32mm!important;height:32mm!important}
      #invPrint .id{font-size:min(16pt, calc(64mm / var(--n,12)))}#invPrint .ln{font-size:9pt}#invPrint .how{font-size:7pt}}`;
    document.head.appendChild(st); }
  area.innerHTML = boxes.map(b=>`<div style="zoom:${scale}">${labelHtml(m, b, b.location)}</div>`).join('');
  await Promise.all($$('[data-qr]', area).map(el=>renderQR(el, qrText(el.dataset.qr), 120)));
  await Promise.all($$('img', area).map(i=>i.decode ? i.decode().catch(()=>{}) : null));   // รอรูป QR พร้อมก่อนสั่งพิมพ์
  document.body.classList.add('inv-printing');
  setTimeout(()=>{ window.print(); setTimeout(()=>document.body.classList.remove('inv-printing'), 500); }, 300);
}

/* ---------- CSV (เปิดด้วย Excel) ---------- */
function downloadCsv(name, rows){
  if(!rows.length){ toast('ไม่มีข้อมูล'); return; }
  const cols = Object.keys(rows[0]);
  const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const csv = '﻿' + [cols.join(','), ...rows.map(r=>cols.map(c=>q(r[c])).join(','))].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8' })); a.download = name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
}

window.INV = { API, LS, esc, $, $$, ic, api, meta, brandOf, brandHtml, boxChip, boxTag, label, fmtDate, today, toast, fail, sheet, confirmBox, promptBox,
  actor, setActor, mountActorChip, pickPerson, needActor, loadScript, pickFile, fileToJpeg, uploadFile, photoUrl, viewPhoto,
  scanCode, shrinkImage, ocrImage, snCandidates, snMerge, snInput, snMergeTool, boxUrl, qrText, renderQR, labelHtml, printLabels, downloadCsv };
})();
