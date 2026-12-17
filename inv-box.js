/* ============================================================
   inv-box.js — หน้าต่างกล่อง (ใช้ร่วมกันทุกหน้าในระบบคลัง)
   INV.openBox(code)    ดูกล่อง: ของข้างใน · ตำแหน่ง · กล่องซ้อน/กอง · ประวัติ · QR
   INV.boxForm()        สร้างกล่องใหม่ (รหัส แบรนด์-สาขา-เลขกล่อง เช่น GD-0012-0501)
   INV.moveBox()        ย้ายกล่อง (ห้อง / ตู้-ชั้น / ใส่ในกล่องอื่น / วางในกอง)
   INV.itemForm()       เพิ่ม/แก้ของในกล่อง (มีปุ่ม S/N สแกน/ถ่ายรูป)
   INV.itemActions()    เบิก / ยืม / รับเพิ่ม / ชำรุด / ย้าย / แยกชิ้น
   ============================================================ */
(function(){
'use strict';
const { esc, $, $$, ic, api, meta, brandOf, brandHtml, label, fmtDate, toast, fail, sheet, confirmBox, promptBox, needActor } = INV;

const COND_CLS = { good:'ok', open:'wait', nolid:'wait', dmg:'bad', weak:'bad', def:'bad', unk:'mute' };
const ORG_CLS = { unorganized:'bad', processing:'wait', organized:'ok' };
const KIND = { create:'สร้างกล่อง', in:'รับเข้า', out:'เบิกออก', return:'คืนเข้า', borrow:'ยืม', damage:'ชำรุด', lost:'สูญหาย', repair:'ส่งซ่อม',
  dispose:'จำหน่ายออก', adjust:'ปรับยอด', move:'ย้ายตำแหน่ง', move_room:'ย้ายห้อง', move_item:'ย้ายของ', split:'แยกชิ้น', edit:'แก้ไข',
  remove:'ลบรายการ', relabel:'เปลี่ยนรหัส', delete:'ลบกล่อง', wo_create:'เปิดใบงาน', wo_status:'สถานะใบงาน', wo_delete:'ลบใบงาน' };
INV.KIND = KIND;
const ZONES = ['UNSORTED', 'พื้น', 'ตู้ A › ชั้น 1', 'ตู้ A › ชั้น 2', 'ตู้ B › ชั้น 1', 'ชั้นวาง 1', 'โต๊ะอุปกรณ์'];
const ITEM_NAMES = ['เครื่อง POS', 'เครื่องรูดบัตร EDC', 'TrueMoney สแกน QR', 'ลิ้นชักเก็บเงิน', 'กล้องวงจรปิด CCTV', 'กล่อง NVR บันทึกกล้อง', 'เซิร์ฟเวอร์ร้าน',
  'Switch Hub', 'UPS', 'Mouse', 'Keyboard', 'I-Beacon', 'Router Wi-Fi', 'เครื่องสแกนนิ้ว', 'Printer', 'สาย LAN', 'สาย POS', 'Adapter'];

let branchesP = null;
function branches(){
  if(!branchesP) branchesP = api('/branches').then(r=>r.data || []).catch(e=>{ branchesP = null; return []; });
  return branchesP;
}
INV.branches = branches;
INV.branchesReset = ()=>{ branchesP = null; };

/* ---------- เลือกสาขา (ค้นหาจากข้อมูลสาขาเดิมของระบบรถ) ---------- */
async function pickBranch(group, current=''){
  const all = await branches();
  const list = all.filter(b=>!group || b.Brand === group);
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title:'เลือกสาขา' + (group ? ' · ' + group : ''), body:`
      <input data-q placeholder="ค้นหารหัสสาขา หรือชื่อ" value="">
      <div class="list" data-l style="margin-top:8px;max-height:52vh;overflow:auto"></div>
      <div class="field" style="margin-top:10px"><span>ไม่มีในรายการ: พิมพ์รหัสสาขาเอง</span><div class="row nw"><input data-own placeholder="เช่น 1028" value="${esc(current)}"><button class="btn" data-use>ใช้รหัสนี้</button></div></div>
      <button class="btn block" data-none style="margin-top:6px">ไม่ผูกสาขา (ของส่วนกลาง = 0000)</button>`,
      onClose(){ if(!done) res(null); } });
    const q = $('[data-q]', s.el), l = $('[data-l]', s.el);
    const draw = ()=>{
      const k = q.value.trim().toLowerCase();
      const r = list.filter(b=>!k || (b.ShopID + ' ' + b.Code + ' ' + b.Name).toLowerCase().includes(k)).slice(0, 80);
      l.innerHTML = r.length ? r.map(b=>`<button class="li" data-id="${esc(b.ShopID)}" data-n="${esc(b.Name)}"><span class="code">${esc(b.ShopID)}</span><span class="main"><span class="t">${esc(b.Name)}</span><span class="s">${esc(b.Brand)} · ${esc(b.Code)}</span></span></button>`).join('') : '<div class="empty small">ไม่พบ</div>';
      $$('[data-id]', l).forEach(x=>x.onclick = ()=>{ done = true; res({ shop_id:x.dataset.id, name:x.dataset.n }); s.close(); });
    };
    q.addEventListener('input', draw); draw(); setTimeout(()=>q.focus(), 350);
    $('[data-use]', s.el).onclick = ()=>{ const v = $('[data-own]', s.el).value.trim(); if(!v) return; done = true; res({ shop_id:v, name:'' }); s.close(); };
    $('[data-none]', s.el).onclick = ()=>{ done = true; res({ shop_id:'0000', name:'ส่วนกลาง' }); s.close(); };
  });
}
INV.pickBranch = pickBranch;
function shopNorm(s){ s = String(s||'').replace(/[^0-9A-Za-z]/g, '').toUpperCase(); if(!s) return '0000'; return /^\d+$/.test(s) && s.length <= 4 ? s.padStart(4, '0') : s; }

/* ---------- เลือกกล่อง (ค้นหา / สแกน) ---------- */
async function pickBox(title='เลือกกล่อง', { exclude=null } = {}){
  const m = await meta();
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title, body:`<div class="row nw"><input data-q placeholder="พิมพ์รหัสกล่อง ชื่อ หรือของข้างใน"><button class="btn" data-scan>${ic('qr')}</button></div><div class="list" data-l style="margin-top:8px;max-height:56vh;overflow:auto"><div class="loading">กำลังโหลด…</div></div>`,
      onClose(){ if(!done) res(null); } });
    const q = $('[data-q]', s.el), l = $('[data-l]', s.el); let t = 0;
    const draw = async ()=>{
      try{
        const r = await api('/inv/boxes?limit=80&q=' + encodeURIComponent(q.value.trim()));
        const rows = r.data.filter(b=>b.id !== exclude);
        l.innerHTML = rows.length ? rows.map(b=>`<button class="li" data-c="${esc(b.code)}" data-id="${b.id}">${INV.boxTag(m, b)}<span class="main"><span class="t">${esc(b.name||'')}</span><span class="s">${esc(b.location)} · ${b.item_qty} ชิ้น</span></span></button>`).join('') : '<div class="empty small">ไม่พบกล่อง</div>';
        $$('.li', l).forEach(x=>x.onclick = ()=>{ done = true; res({ id:+x.dataset.id, code:x.dataset.c }); s.close(); });
      }catch(e){ l.innerHTML = `<div class="empty small">${esc(e.message)}</div>`; }
    };
    q.addEventListener('input', ()=>{ clearTimeout(t); t = setTimeout(draw, 250); });
    $('[data-scan]', s.el).onclick = async ()=>{ const v = await INV.scanCode({ title:'สแกน QR กล่อง', qrOnly:true }); if(v){ q.value = codeFromScan(v); draw(); } };
    draw();
  });
}
INV.pickBox = pickBox;
function codeFromScan(v){
  const t = String(v || '').trim();
  const m = t.match(/[#?&]box=([^&\s#]+)/);
  return (m ? decodeURIComponent(m[1]) : t).replace(/\s+/g, '').toUpperCase();
}
INV.codeFromScan = codeFromScan;

/* ---------- สร้างกล่อง ---------- */
async function boxForm({ prefill={}, title='สร้างกล่องใหม่', submitText='สร้างกล่อง', returnSpec=false } = {}){
  const m = await meta();
  const st = Object.assign({ brand:'UN', shop_id:'0000', shop_name:'', seq:'', room_id: (m.rooms[0]||{}).id || '', zone:'UNSORTED', box_condition:'unk', org_status:'unorganized', name:'', note:'', stack_name:'', stack_level:'', parent:null, photos:[] }, prefill);
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title, body:`
      <div class="field"><span>แบรนด์ (ตัวย่อหน้าเลขกล่อง)</span><div class="seg" data-brand>${m.brands.filter(b=>b.active).map(b=>`<button type="button" data-b="${esc(b.code)}"><span class="brand"><i style="background:${esc(b.color)}"></i>${esc(b.code)}</span></button>`).join('')}</div><div class="hint" data-bname></div></div>
      <div class="f2">
        <div class="field"><span>สาขา (4 หลัก)</span><button type="button" class="btn" data-shop style="justify-content:flex-start"></button></div>
        <div class="field"><span>เลขกล่อง</span><input data-seq inputmode="numeric" placeholder="อัตโนมัติ" value="${esc(st.seq)}"><div class="hint">ว่าง = รันเลขถัดไปให้ · ใส่เองได้ถ้ามีฉลากเดิม</div></div>
      </div>
      <div class="warn info" style="justify-content:center"><span>รหัสกล่อง: <b class="code" data-preview style="font-size:17px">…</b></span></div>
      <div class="field"><span>ชื่อกล่อง / ของโดยรวม (ไม่บังคับ)</span><input data-name value="${esc(st.name)}" placeholder="เช่น อุปกรณ์ปิดร้าน Kiosk 091"></div>
      <div class="f2">
        <div class="field"><span>ห้อง</span><select data-room><option value="">ยังไม่ระบุ</option>${m.rooms.filter(r=>r.active).map(r=>`<option value="${r.id}" ${String(r.id)===String(st.room_id)?'selected':''}>${esc(r.name)}</option>`).join('')}</select></div>
        <div class="field"><span>ตำแหน่ง (ตู้ › ชั้น / พื้น / UNSORTED)</span><input data-zone list="invZones" value="${esc(st.zone)}"></div>
      </div>
      <datalist id="invZones">${ZONES.map(z=>`<option value="${esc(z)}">`).join('')}</datalist>
      <div class="field"><span>สภาพกล่อง</span><div class="seg" data-cond>${m.box_conditions.map(c=>`<button type="button" data-c="${c.key}">${esc(c.name)}</button>`).join('')}</div></div>
      <details style="margin:4px 0 10px"><summary class="small tx2" style="cursor:pointer;min-height:32px">กล่องซ้อน / กอง / ขนาด / รูป (ไม่บังคับ)</summary>
        <div class="field" style="margin-top:8px"><span>อยู่ภายในกล่องอื่น</span><div class="row nw"><button type="button" class="btn grow" data-parent style="justify-content:flex-start">${st.parent ? esc(st.parent.code) : 'ไม่ได้อยู่ในกล่องอื่น'}</button><button type="button" class="btn" data-parent-x>${ic('close')}</button></div></div>
        <div class="f2"><div class="field"><span>วางในกอง (ชื่อกอง)</span><input data-stack value="${esc(st.stack_name)}" placeholder="เช่น S-01"></div>
          <div class="field"><span>ชั้นที่ (1 = ล่างสุด)</span><input data-level inputmode="numeric" value="${esc(st.stack_level)}"></div></div>
        <div class="f3"><div class="field"><span>กว้าง cm</span><input data-w inputmode="numeric"></div><div class="field"><span>สูง cm</span><input data-h inputmode="numeric"></div><div class="field"><span>ลึก cm</span><input data-d inputmode="numeric"></div></div>
        <div class="field"><span>รูปกล่อง</span><div class="photo-thumbs" data-ph></div><button type="button" class="btn sm" data-addph style="margin-top:6px">${ic('cam')} ถ่าย/เลือกรูป</button></div>
        <div class="field"><span>หมายเหตุ</span><textarea data-note>${esc(st.note)}</textarea></div>
      </details>`,
      foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>${esc(submitText)}</button>`,
      onClose(){ if(!done) res(null); } });
    const E = s.el;
    const drawPh = ()=>{ $('[data-ph]', E).innerHTML = st.photos.map(u=>`<img src="${esc(INV.photoUrl(u))}" alt="">`).join(''); };
    const segSet = (sel, attr, val)=>$$(sel + ' button', E).forEach(b=>b.classList.toggle('on', b.dataset[attr] === val));
    let pt = 0;
    const preview = ()=>{
      const b = brandOf(m, st.brand);
      $('[data-bname]', E).textContent = b.name + (b.branch_group ? ` · สาขากลุ่ม ${b.branch_group}` : '');
      $('[data-shop]', E).innerHTML = `<span class="code">${esc(shopNorm(st.shop_id))}</span><span class="tx2 small" style="margin-left:6px;overflow:hidden;text-overflow:ellipsis">${esc(st.shop_name||'')}</span>`;
      const seq = $('[data-seq]', E).value.trim();
      clearTimeout(pt);
      if(seq){ $('[data-preview]', E).textContent = `${st.brand}-${shopNorm(st.shop_id)}-${String(+seq||0).padStart(4,'0')}`; return; }
      $('[data-preview]', E).textContent = '…';
      pt = setTimeout(async ()=>{ try{ const r = await api(`/inv/boxes/next-code?brand=${encodeURIComponent(st.brand)}&shop_id=${encodeURIComponent(st.shop_id)}`); $('[data-preview]', E).textContent = r.code; }catch(e){ $('[data-preview]', E).textContent = `${st.brand}-${shopNorm(st.shop_id)}-????`; } }, 200);
    };
    $$('[data-brand] button', E).forEach(b=>b.onclick = ()=>{
      const prevGroup = brandOf(m, st.brand).branch_group;
      st.brand = b.dataset.b; segSet('[data-brand]', 'b', st.brand);
      if(brandOf(m, st.brand).branch_group !== prevGroup || !brandOf(m, st.brand).branch_group){ if(!brandOf(m, st.brand).branch_group){ st.shop_id = '0000'; st.shop_name = 'ส่วนกลาง'; } }
      preview();
    });
    $$('[data-cond] button', E).forEach(b=>b.onclick = ()=>{ st.box_condition = b.dataset.c; segSet('[data-cond]', 'c', st.box_condition); });
    $('[data-shop]', E).onclick = async ()=>{ const r = await pickBranch(brandOf(m, st.brand).branch_group, st.shop_id); if(r){ st.shop_id = r.shop_id; st.shop_name = r.name; preview(); } };
    $('[data-seq]', E).addEventListener('input', preview);
    $('[data-parent]', E).onclick = async ()=>{ const b = await pickBox('อยู่ภายในกล่องไหน'); if(b){ st.parent = b; $('[data-parent]', E).textContent = b.code; } };
    $('[data-parent-x]', E).onclick = ()=>{ st.parent = null; $('[data-parent]', E).textContent = 'ไม่ได้อยู่ในกล่องอื่น'; };
    $('[data-addph]', E).onclick = async ()=>{ const fs = await INV.pickFile({ multiple:true }); for(const f of fs||[]){ try{ st.photos.push(await INV.uploadFile(f)); drawPh(); }catch(e){ fail(e); } } };
    segSet('[data-brand]', 'b', st.brand); segSet('[data-cond]', 'c', st.box_condition); preview(); drawPh();
    $('[data-n]', E).onclick = ()=>s.close();
    $('[data-y]', E).onclick = async ()=>{
      const n = v=>{ v = String(v||'').trim(); return v ? parseInt(v, 10) : null; };
      let actor; try{ actor = await needActor(); }catch(e){ return fail(e); }
      const spec = { brand:st.brand, shop_id:st.shop_id, seq: n($('[data-seq]', E).value), name:$('[data-name]', E).value.trim(),
        room_id: n($('[data-room]', E).value), zone:$('[data-zone]', E).value.trim() || 'UNSORTED', parent_id: st.parent ? st.parent.id : null,
        stack_name:$('[data-stack]', E).value.trim(), stack_level:n($('[data-level]', E).value), box_condition:st.box_condition,
        org_status: st.org_status, size_w:n($('[data-w]', E).value), size_h:n($('[data-h]', E).value), size_d:n($('[data-d]', E).value),
        photos: st.photos, note:$('[data-note]', E).value.trim(), wo_id: st.wo_id || null, plan_obj: st.plan_obj || '', actor };
      if(returnSpec){ done = true; res(spec); s.close(); return; }
      const btn = $('[data-y]', E); btn.disabled = true;
      try{ const r = await api('/inv/boxes', { body: spec }); done = true; toast('สร้างกล่อง ' + r.code + ' แล้ว', 'ok'); res(r); s.close(); }
      catch(e){ fail(e); btn.disabled = false; }
    };
  });
}
INV.boxForm = boxForm;

/* ---------- ย้ายกล่อง ---------- */
async function moveBox(box){
  const m = await meta();
  const st = { parent: box.parent_id ? { id: box.parent_id, code: '(กล่องแม่เดิม)' } : null };
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title:'ย้ายกล่อง ' + box.code, body:`
      <p class="small tx2" style="margin-top:0">ตอนนี้: ${esc(box.location)}</p>
      <div class="f2"><div class="field"><span>ห้อง</span><select data-room><option value="">ยังไม่ระบุ</option>${m.rooms.filter(r=>r.active).map(r=>`<option value="${r.id}" ${r.id===box.room_id?'selected':''}>${esc(r.name)}</option>`).join('')}</select></div>
      <div class="field"><span>ตำแหน่ง</span><input data-zone list="invZones2" value="${esc(box.zone||'')}"></div></div>
      <datalist id="invZones2">${ZONES.map(z=>`<option value="${esc(z)}">`).join('')}</datalist>
      <div class="field"><span>อยู่ภายในกล่องอื่น (ย้ายตามกล่องแม่อัตโนมัติ)</span><div class="row nw"><button type="button" class="btn grow" data-parent style="justify-content:flex-start">${st.parent ? 'อยู่ในกล่องอื่น' : 'ไม่ได้อยู่ในกล่องอื่น'}</button><button type="button" class="btn" data-px>${ic('close')}</button></div></div>
      <div class="f2"><div class="field"><span>กอง (วางซ้อนบนกล่องอื่น)</span><input data-stack value="${esc(box.stack_name||'')}" placeholder="เช่น S-01"></div>
      <div class="field"><span>ชั้นที่ (1 = ล่างสุด)</span><input data-level inputmode="numeric" value="${esc(box.stack_level||'')}"></div></div>
      <div class="field"><span>หมายเหตุ / เหตุผล</span><input data-note placeholder="ไม่บังคับ"></div>
      <p class="tiny mute">"อยู่ใน" = กล่องเล็กถูกใส่ไว้ในกล่องใหญ่ · "กอง" = วางซ้อนกันเฉยๆ ย้ายทีละใบได้</p>`,
      foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>บันทึกตำแหน่ง</button>`,
      onClose(){ if(!done) res(null); } });
    const E = s.el;
    $('[data-parent]', E).onclick = async ()=>{ const b = await pickBox('ใส่ไว้ในกล่องไหน', { exclude: box.id }); if(b){ st.parent = b; $('[data-parent]', E).textContent = 'อยู่ใน ' + b.code; } };
    $('[data-px]', E).onclick = ()=>{ st.parent = null; $('[data-parent]', E).textContent = 'ไม่ได้อยู่ในกล่องอื่น'; };
    $('[data-n]', E).onclick = ()=>s.close();
    $('[data-y]', E).onclick = async ()=>{
      let actor; try{ actor = await needActor(); }catch(e){ return fail(e); }
      const lv = $('[data-level]', E).value.trim();
      try{
        const r = await api(`/inv/boxes/${box.id}/move`, { body:{ room_id: +$('[data-room]', E).value || null, zone:$('[data-zone]', E).value.trim(),
          plan_obj: box.plan_obj || '', parent_id: st.parent ? st.parent.id : null, stack_name:$('[data-stack]', E).value.trim(), stack_level: lv ? +lv : null,
          note:$('[data-note]', E).value.trim(), actor } });
        done = true; toast('ย้ายแล้ว: ' + r.location, 'ok'); res(r); s.close();
      }catch(e){ fail(e); }
    };
  });
}
INV.moveBox = moveBox;

/* ---------- เพิ่ม / แก้ของในกล่อง ---------- */
async function itemForm(box, item=null){
  const m = await meta();
  const st = { serial: item ? item.serial_no || '' : '', sn_source:'', sn_image:'', photo: item ? item.photo || '' : '', qty: item ? item.qty : 1 };
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title: item ? 'แก้ไขรายการ' : 'เพิ่มของเข้ากล่อง ' + box.code, body:`
      <div class="field"><span>ชื่ออุปกรณ์</span><input data-name list="invItemNames" value="${esc(item ? item.name : '')}" placeholder="เช่น เครื่อง POS"></div>
      <datalist id="invItemNames">${ITEM_NAMES.map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
      <div class="f2"><div class="field"><span>หมวด</span><select data-cat><option value="">-</option>${m.categories.map(c=>`<option ${item && item.category===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><span>หน่วย</span><input data-unit value="${esc(item ? item.unit : 'ชิ้น')}" list="invUnits"><datalist id="invUnits"><option value="ชิ้น"><option value="เครื่อง"><option value="เส้น"><option value="ตัว"><option value="ชุด"><option value="กล่อง"></datalist></div></div>
      ${item ? `<p class="small tx2">จำนวนปัจจุบัน ${item.qty} ${esc(item.unit)} — เปลี่ยนจำนวนด้วยปุ่ม เบิก / รับเพิ่ม เพื่อให้มีประวัติ</p>` : `
      <div class="field"><span>จำนวน</span><div class="stepper"><button type="button" data-d="-1">−</button><input data-qty inputmode="numeric" value="1"><button type="button" data-d="1">+</button></div><div class="hint" data-qh></div></div>`}
      <div class="field"><span>Serial Number (S/N)</span><button type="button" class="btn" data-sn style="justify-content:flex-start">${ic('sn')} <span data-snv></span></button><div class="hint">มี S/N = บันทึกทีละ 1 ชิ้น · ไม่มีหรือยังไม่ได้อ่าน เว้นไว้ก่อนได้ ใส่ทีหลังได้</div></div>
      <div class="f2"><div class="field"><span>Adapter V</span><input data-v inputmode="decimal" placeholder="ไม่ระบุ" value="${esc(item ? item.adapter_v : '')}"></div>
      <div class="field"><span>Adapter A</span><input data-a inputmode="decimal" placeholder="ไม่ระบุ" value="${esc(item ? item.adapter_a : '')}"></div></div>
      <div class="field"><span>รูป</span><div class="row"><div class="photo-thumbs" data-ph></div><button type="button" class="btn sm" data-addph>${ic('cam')} ถ่าย/เลือกรูป</button></div></div>
      <div class="field"><span>หมายเหตุ</span><input data-note value="${esc(item ? item.note || '' : '')}"></div>`,
      foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>${item ? 'บันทึก' : 'เพิ่มเข้ากล่อง'}</button>`,
      onClose(){ if(!done) res(null); } });
    const E = s.el;
    const draw = ()=>{
      $('[data-snv]', E).innerHTML = st.serial ? `<span class="code">${esc(st.serial)}</span>` : '<span class="mute">ยังไม่มี · แตะเพื่อพิมพ์ / สแกน / ถ่ายรูป</span>';
      const q = $('[data-qty]', E);
      if(q){ if(st.serial){ q.value = 1; q.disabled = true; $('[data-qh]', E).textContent = 'มี S/N จำนวนเป็น 1 อัตโนมัติ'; } else { q.disabled = false; $('[data-qh]', E).textContent = ''; } }
      $('[data-ph]', E).innerHTML = st.photo ? `<img src="${esc(INV.photoUrl(st.photo))}" alt="">` : '';
    };
    $$('[data-d]', E).forEach(b=>b.onclick = ()=>{ const q = $('[data-qty]', E); q.value = Math.max(1, (+q.value||0) + (+b.dataset.d)); });
    $('[data-sn]', E).onclick = async ()=>{ const r = await INV.snInput({ value: st.serial, itemName: $('[data-name]', E).value }); if(r){ st.serial = r.serial; st.sn_source = r.source; st.sn_image = r.image; draw(); } };
    $('[data-addph]', E).onclick = async ()=>{ const f = await INV.pickFile(); if(f){ try{ st.photo = await INV.uploadFile(f); draw(); }catch(e){ fail(e); } } };
    draw();
    $('[data-n]', E).onclick = ()=>s.close();
    const save = async (force)=>{
      let actor; try{ actor = await needActor(); }catch(e){ return fail(e); }
      const body = { name:$('[data-name]', E).value.trim(), category:$('[data-cat]', E).value, unit:$('[data-unit]', E).value.trim() || 'ชิ้น',
        serial_no: st.serial, adapter_v:$('[data-v]', E).value.trim(), adapter_a:$('[data-a]', E).value.trim(), photo: st.photo,
        note:$('[data-note]', E).value.trim(), actor, force: !!force, sn_source: st.sn_source, sn_image: st.sn_image };
      if(!body.name) return toast('ใส่ชื่ออุปกรณ์ก่อน', 'bad');
      try{
        if(item) await api('/inv/items/' + item.id, { method:'PUT', body });
        else { body.qty = st.serial ? 1 : Math.max(1, +$('[data-qty]', E).value || 1); await api(`/inv/boxes/${box.id}/items`, { body }); }
        done = true; toast('บันทึกแล้ว', 'ok'); res(true); s.close();
      }catch(e){
        if(e.status === 409 && e.data && e.data.matches){
          const ok = await confirmBox(`${e.data.message}: ${e.data.matches.map(x=>`${x.name} (${x.box_code||x.location})`).join(', ')} — ยืนยันบันทึกซ้ำ?`, 'บันทึกซ้ำ', true);
          if(ok) save(true);
        } else fail(e);
      }
    };
    $('[data-y]', E).onclick = ()=>save(false);
  });
}
INV.itemForm = itemForm;

/* ---------- ทำรายการกับของ 1 รายการ ---------- */
async function itemActions(box, it, refresh){
  const s = sheet({ title: it.name, body:`
    <p class="small tx2" style="margin-top:0">${esc(box.code)} · คงเหลือ <b>${it.qty}</b> ${esc(it.unit)}${it.serial_no ? ` · S/N <span class="code">${esc(it.serial_no)}</span>` : ''}${it.adapter_v ? ` · Adapter ${esc(it.adapter_v)}V${it.adapter_a ? ' '+esc(it.adapter_a)+'A' : ''}` : ''}</p>
    <div class="grid" style="grid-template-columns:repeat(2,1fr)">
      <button class="btn" data-k="out" ${it.qty?'':'disabled'}>${ic('out')} เบิกออก</button>
      <button class="btn" data-k="borrow" ${it.qty?'':'disabled'}>${ic('hand')} ยืม (ต้องคืน)</button>
      <button class="btn" data-k="in" ${it.serial_no?'disabled':''}>${ic('in')} รับเพิ่ม / คืนเข้า</button>
      <button class="btn" data-k="sn">${ic('sn')} ${it.serial_no ? 'แก้ S/N' : 'ใส่ S/N'}</button>
      <button class="btn" data-k="move" ${it.qty?'':'disabled'}>${ic('move')} ย้ายไปกล่องอื่น</button>
      <button class="btn" data-k="split" ${it.qty>1?'':'disabled'}>${ic('copy')} แยก 1 ชิ้น (ใส่ S/N)</button>
      <button class="btn" data-k="damage" ${it.qty?'':'disabled'}>${ic('alert')} ชำรุด / ส่งซ่อม / สูญหาย</button>
      <button class="btn" data-k="adjust">${ic('list')} ตรวจนับ ปรับยอด</button>
      <button class="btn" data-k="edit">${ic('edit')} แก้ไขรายละเอียด</button>
      <button class="btn danger" data-k="del">${ic('trash')} ลบ (บันทึกผิด)</button>
    </div>${it.photo ? `<img src="${esc(INV.photoUrl(it.photo))}" style="width:100%;max-height:240px;object-fit:contain;margin-top:10px;border-radius:10px" alt="">` : ''}` });
  const done = ()=>{ s.close(); refresh && refresh(); };
  const qtyAsk = (title, max, extra='')=>new Promise(res=>{
    let ok = false;
    const q = sheet({ title, body:`<div class="field"><span>จำนวน${max ? ` (มี ${max})` : ''}</span><div class="stepper"><button type="button" data-d="-1">−</button><input data-q inputmode="numeric" value="1"><button type="button" data-d="1">+</button></div></div>${extra}<div class="field"><span>หมายเหตุ / เหตุผล</span><input data-note placeholder="เช่น ส่งไปสาขา 0099"></div>`,
      foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>บันทึก</button>`, onClose(){ if(!ok) res(null); } });
    $$('[data-d]', q.el).forEach(b=>b.onclick = ()=>{ const i = $('[data-q]', q.el); i.value = Math.max(1, Math.min(max||99999, (+i.value||0) + (+b.dataset.d))); });
    $('[data-n]', q.el).onclick = ()=>q.close();
    $('[data-y]', q.el).onclick = ()=>{ ok = true; const out = { qty: Math.max(1, +$('[data-q]', q.el).value || 1), note: $('[data-note]', q.el).value.trim() };
      $$('[data-x-f]', q.el).forEach(i=>out[i.dataset.xF] = i.value.trim()); res(out); q.close(); };
  });
  const adjust = async (kind, qty, extra={})=>{
    const actor = await needActor();
    await api(`/inv/items/${it.id}/adjust`, { body: Object.assign({ kind, qty, actor }, extra) });
    toast((KIND[kind]||kind) + ' แล้ว', 'ok'); done();
  };
  $$('[data-k]', s.el).forEach(b=>b.onclick = async ()=>{
    try{
      const k = b.dataset.k;
      if(k === 'out'){ const r = await qtyAsk('เบิกออก', it.qty, `<div class="field"><span>ผู้รับ / ปลายทาง</span><input data-x-f="person" placeholder="เช่น สาขา GD0937, ช่าง"></div>`); if(r) await adjust('out', r.qty, { note:r.note, person:r.person }); }
      else if(k === 'borrow'){
        const who = await INV.pickPerson('ใครยืม'); if(!who) return;
        const r = await qtyAsk('ยืม · ' + who, it.qty, `<div class="field"><span>กำหนดคืน (ไม่บังคับ)</span><input type="date" data-x-f="due_date"></div>`);
        if(r) await adjust('borrow', r.qty, { person: who, note: r.note, due_date: r.due_date });
      }
      else if(k === 'in'){ const r = await qtyAsk('รับเพิ่ม / คืนเข้ากล่อง'); if(r) await adjust('in', r.qty, { note:r.note }); }
      else if(k === 'sn'){
        const r = await INV.snInput({ value: it.serial_no, itemName: it.name }); if(!r) return;
        if(r.serial && it.qty > 1){ toast('รายการนี้มีหลายชิ้น กด "แยก 1 ชิ้น" ก่อน', 'bad'); return; }
        const actor = await needActor();
        try{ await api('/inv/items/' + it.id, { method:'PUT', body:{ serial_no: r.serial, actor, sn_source: r.source, sn_image: r.image } }); }
        catch(e){
          if(e.status === 409 && e.data && e.data.matches && await confirmBox(e.data.message + ' — ยืนยันบันทึกซ้ำ?', 'บันทึกซ้ำ', true))
            await api('/inv/items/' + it.id, { method:'PUT', body:{ serial_no: r.serial, actor, force:true, sn_source: r.source, sn_image: r.image } });
          else throw e;
        }
        toast('บันทึก S/N แล้ว', 'ok'); done();
      }
      else if(k === 'move'){
        const dst = await pickBox('ย้ายไปกล่องไหน', { exclude: box.id }); if(!dst) return;
        const r = it.qty > 1 ? await qtyAsk('ย้ายกี่ชิ้น', it.qty) : { qty:1, note:'' }; if(!r) return;
        const actor = await needActor();
        await api(`/inv/items/${it.id}/move`, { body:{ to_box: String(dst.id), qty: r.qty, actor, note: r.note } }); toast('ย้ายไป ' + dst.code + ' แล้ว', 'ok'); done();
      }
      else if(k === 'split'){
        const actor = await needActor();
        const r = await api(`/inv/items/${it.id}/move`, { body:{ to_box: String(box.id), qty: 1, actor, note:'แยกเพื่อใส่ S/N' } });
        const sn = await INV.snInput({ itemName: it.name });
        if(sn && sn.serial){
          try{ await api('/inv/items/' + r.id, { method:'PUT', body:{ serial_no: sn.serial, actor, sn_source: sn.source, sn_image: sn.image } }); }
          catch(e){ if(e.status === 409 && await confirmBox((e.data && e.data.message || 'S/N ซ้ำ') + ' — ยืนยัน?', 'บันทึกซ้ำ', true)) await api('/inv/items/' + r.id, { method:'PUT', body:{ serial_no: sn.serial, actor, force:true } }); }
        }
        toast('แยกแล้ว', 'ok'); done();
      }
      else if(k === 'damage'){
        const r = await qtyAsk('ชำรุด / ส่งซ่อม / สูญหาย', it.qty, `<div class="field"><span>ประเภท</span><select data-x-f="kind"><option value="damage">ชำรุด (เอาออกจากยอดใช้งานได้)</option><option value="repair">ส่งซ่อม</option><option value="lost">สูญหาย</option><option value="dispose">จำหน่ายออก</option></select></div>`);
        if(r){ if(!r.note && r.kind !== 'repair') return toast('ต้องใส่หมายเหตุ/เหตุผล', 'bad'); await adjust(r.kind, r.qty, { note: r.note || 'ส่งซ่อม' }); }
      }
      else if(k === 'adjust'){
        const v = await promptBox('ตรวจนับแล้วเหลือจริงกี่ ' + it.unit, { value: String(it.qty) }); if(v === null) return;
        const why = await promptBox('เหตุผลที่ปรับยอด', { placeholder:'เช่น ตรวจนับประจำเดือน' }); if(!why) return toast('ต้องใส่เหตุผล', 'bad');
        await adjust('adjust', Math.max(0, parseInt(v, 10) || 0), { note: why });
      }
      else if(k === 'edit'){ s.close(); if(await itemForm(box, it)) refresh && refresh(); }
      else if(k === 'del'){
        if(!await confirmBox(`ลบ "${it.name}" ออกจากกล่อง? (ใช้กรณีบันทึกผิด ประวัติการลบยังอยู่)`, 'ลบ', true)) return;
        const actor = await needActor();
        await api(`/inv/items/${it.id}?actor=${encodeURIComponent(actor)}`, { method:'DELETE' }); toast('ลบแล้ว'); done();
      }
    }catch(e){ fail(e); }
  });
}
INV.itemActions = itemActions;

/* ---------- เลือก 1 ตัวเลือกจากรายการ (เมนู "อื่นๆ") ---------- */
function choose(title, opts){
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title, body:`<div class="list">${opts.map(o=>`<button class="li${o.danger ? ' danger' : ''}" data-k="${esc(o.k)}" ${o.off ? 'disabled style="opacity:.45"' : ''}>${ic(o.i || 'chev')}<span class="main"><span class="t">${esc(o.t)}</span>${o.s ? `<span class="s">${esc(o.s)}</span>` : ''}</span></button>`).join('')}</div>`,
      onClose(){ if(!done) res(null); } });
    $$('[data-k]', s.el).forEach(b=>b.onclick = ()=>{ done = true; res(b.dataset.k); s.close(); });
  });
}
INV.choose = choose;

/* ---------- ดูของ 1 รายการ: รูป + ข้อมูล (แตะรายการในกล่อง) ---------- */
async function itemView(box, it, refresh){
  const photos = [it.photo].filter(Boolean);
  const s = sheet({ title: it.name, body:`
    ${photos.length ? `<div class="gallery one">${photos.map(u=>`<img src="${esc(INV.photoUrl(u))}" data-ph="${esc(u)}" alt="รูป ${esc(it.name)}">`).join('')}</div>`
      : `<div class="nophoto">${ic('img')}<span>ยังไม่มีรูป · กดปุ่ม "รูป" ด้านล่างเพื่อถ่ายเพิ่ม</span></div>`}
    <dl class="kv" style="margin-top:12px">
      <dt>จำนวน</dt><dd><b>${it.qty}</b> ${esc(it.unit || '')}</dd>
      <dt>S/N</dt><dd>${it.serial_no ? `<span class="code">${esc(it.serial_no)}</span>` : '<span class="mute">ยังไม่มี</span>'}</dd>
      ${it.category ? `<dt>หมวด</dt><dd>${esc(it.category)}</dd>` : ''}
      ${it.adapter_v ? `<dt>Adapter</dt><dd>${esc(it.adapter_v)}V${it.adapter_a ? ' ' + esc(it.adapter_a) + 'A' : ''}</dd>` : ''}
      <dt>อยู่ที่</dt><dd><span class="code">${esc(box.code)}</span> · ${esc(box.location || '')}</dd>
      ${it.note ? `<dt>หมายเหตุ</dt><dd>${esc(it.note)}</dd>` : ''}
    </dl>`,
    foot:`<button class="btn" data-more>อื่นๆ…</button><button class="btn" data-photo>${ic('cam')} รูป</button><button class="btn pri" data-edit>${ic('edit')} แก้ไข</button>` });
  $$('[data-ph]', s.el).forEach(x=>x.onclick = ()=>INV.viewPhoto(x.dataset.ph));
  $('[data-photo]', s.el).onclick = async ()=>{
    try{
      const f = await INV.pickFile({ capture:true }); if(!f) return;
      const url = await INV.uploadFile(f); const actor = await needActor();
      await api('/inv/items/' + it.id, { method:'PUT', body:{ photo:url, actor } });
      toast('บันทึกรูปแล้ว', 'ok'); s.close(); refresh && refresh();
    }catch(e){ fail(e); }
  };
  $('[data-edit]', s.el).onclick = async ()=>{ s.close(); if(await itemForm(box, it)) refresh && refresh(); };
  $('[data-more]', s.el).onclick = ()=>{ s.close(); itemActions(box, it, refresh); };
}
INV.itemView = itemView;

/* ---------- หน้าต่างกล่อง ---------- */
async function openBox(code){
  const m = await meta();
  const s = sheet({ title:'กล่อง ' + code, wide:true, body:'<div class="loading">กำลังโหลด…</div>' });
  if(history.replaceState && location.pathname.endsWith('inventory.html')) history.replaceState(null, '', '#box=' + encodeURIComponent(code));
  const onClose = ()=>{ if(location.hash.startsWith('#box=')) history.replaceState(null, '', location.pathname + location.search); };
  const origClose = s.close; s.close = ()=>{ onClose(); origClose(); document.dispatchEvent(new CustomEvent('inv:changed')); };
  const load = async ()=>{
    let d;
    try{ d = await api('/inv/boxes/' + encodeURIComponent(code)); }
    catch(e){ s.body.innerHTML = `<div class="empty"><b>${esc(e.message)}</b>ตรวจสอบรหัสกล่องอีกครั้ง</div>`; return; }
    const b = d.box, br = brandOf(m, b.brand); code = b.code; s.setTitle('กล่อง ' + b.code);
    const total = d.items.reduce((a, i)=>a + i.qty, 0);
    const weakBelow = d.stack.filter(x=>['dmg','weak','def'].includes(x.box_condition)).filter(x=>d.stack.some(y=>(y.stack_level||0) > (x.stack_level||0)));
    s.body.innerHTML = `
      <div class="row nw" style="gap:12px;align-items:flex-start">
        <div style="width:46px;height:46px;border-radius:10px;background:${esc(br.color)};border:4px solid var(--kraft);flex:none"></div>
        <div class="grow">
          <div class="code" style="font-size:22px">${esc(b.code)}</div>
          <div class="small tx2">${esc(br.name)}${b.name ? ' · ' + esc(b.name) : ''}${b.old_codes ? ` · <span class="mute">รหัสเดิม ${esc(b.old_codes)}</span>` : ''}</div>
          <div class="row" style="margin-top:6px;gap:6px">
            <span class="pill ${COND_CLS[b.box_condition]||''}">${esc(label(m.box_conditions, b.box_condition))}</span>
            <span class="pill ${ORG_CLS[b.org_status]||''}">${esc(label(m.org_statuses, b.org_status))}</span>
            <span class="tag">${esc(label(m.box_statuses, b.box_status))}</span>
          </div>
        </div>
        <div data-qr style="flex:none"></div>
      </div>
      <div class="warn info" style="margin-top:10px">${ic('map')}<span><b>ตำแหน่ง:</b> ${esc(b.location)}${d.room ? ` · <a href="inv-plan.html#room=${d.room.id}${b.plan_obj ? '&obj=' + encodeURIComponent(b.plan_obj) : ''}">ดูบนแปลน</a>` : ''}</span></div>
      ${weakBelow.length ? `<div class="warn">${ic('alert')}<span><b>${weakBelow.map(x=>esc(x.code)).join(', ')} สภาพไม่แข็งแรง/ชำรุด</b> แต่มีกล่องวางทับอยู่ ควรย้ายขึ้นบนสุดหรือแยกกอง ห้ามวางของหนักเพิ่ม · รับน้ำหนัก: ยังไม่ได้ประเมิน</span></div>` : ''}
      <div class="row" style="margin:10px 0">
        <button class="btn pri" data-a="add">${ic('plus')} เพิ่มของ</button>
        <button class="btn" data-a="move">${ic('move')} ย้ายที่</button>
        <button class="btn" data-a="print">${ic('print')} พิมพ์ QR</button>
        <button class="btn" data-a="more">อื่นๆ…</button>
      </div>
      ${d.parent || d.children.length || d.stack.length ? `<div class="card" style="margin-bottom:10px">
        ${d.parent ? `<div class="small">อยู่ภายใน ${INV.boxChip(m, d.parent)} (ย้ายตามกล่องแม่)</div>` : ''}
        ${d.children.length ? `<div class="small" style="margin-top:4px">มีกล่องอยู่ข้างใน: ${d.children.map(c=>INV.boxChip(m, c)).join(' ')}</div>` : ''}
        ${d.stack.length ? `<div class="small" style="margin-top:6px">กอง ${esc(b.stack_name)} (บน → ล่าง)</div><div style="display:flex;flex-direction:column;gap:4px;max-width:320px;margin-top:4px">${d.stack.map(x=>`<button class="boxchip" style="--b:${esc(brandOf(m, x.brand).color)};justify-content:space-between" data-box="${esc(x.code)}"><span>${esc(x.code)}${x.id===b.id?' ◀':''}</span><span style="font-family:var(--sans);font-weight:400">ชั้น ${x.stack_level||'?'} · ${esc(label(m.box_conditions, x.box_condition))}</span></button>`).join('')}</div>` : ''}
      </div>` : ''}
      <div class="sec-title">ของในกล่อง · ${total} ชิ้น<span class="grow"></span></div>
      ${d.items.length ? `<div class="list">${d.items.map(i=>`<button class="li" data-item="${i.id}" ${i.qty?'':'style="opacity:.55"'}>
          <span class="main"><span class="t">${esc(i.name)}</span><span class="s">${i.serial_no ? 'S/N <span class="mono">' + esc(i.serial_no) + '</span>' : (['POS Equipment','Payment Equipment','Security & CCTV','Computer & Server'].includes(i.category) ? '<span class="wait">ยังไม่มี S/N</span>' : esc(i.category||''))}${i.adapter_v ? ' · ' + esc(i.adapter_v) + 'V' + (i.adapter_a ? ' ' + esc(i.adapter_a) + 'A' : '') : ''}${i.note ? ' · ' + esc(i.note) : ''}</span></span>
          <span class="end"><b style="font-size:16px;color:var(--tx)">${i.qty}</b> ${esc(i.unit)}</span></button>`).join('')}</div>`
        : `<div class="warn info">${ic('box')}<span>ยังไม่ได้เปิดตรวจของข้างใน (Pending Inspection) กด "เพิ่มของ" เมื่อเปิดกล่องแล้ว</span></div>`}
      ${d.loans.length ? `<div class="sec-title">กำลังถูกยืม<span class="grow"></span></div><div class="list">${d.loans.map(l=>`<div class="li"><span class="main"><span class="t">${esc(l.item_name)} × ${l.qty}</span><span class="s">${esc(l.borrower)} · ตั้งแต่ ${fmtDate(l.out_at)}${l.due_date ? ' · คืน ' + fmtDate(l.due_date) : ''}</span></span><button class="btn sm" data-ret="${l.id}">รับคืน</button></div>`).join('')}</div>` : ''}
      <div class="sec-title">รูปกล่อง<span class="grow"></span><button class="btn sm" data-a="photo">${ic('cam')} เพิ่มรูป</button></div><div class="photo-thumbs">${(b.photos||[]).map(u=>`<img src="${esc(INV.photoUrl(u))}" data-ph="${esc(u)}" alt="">`).join('') || '<span class="small mute">ยังไม่มีรูป</span>'}</div>
      ${d.wo ? `<div class="sec-title">ที่มา<span class="grow"></span></div><a class="li card" href="inventory.html#wo=${d.wo.id}" style="text-decoration:none">${ic('doc')}<span class="main"><span class="t">${esc(d.wo.wo_no)} · ${esc(d.wo.shop_name)}</span><span class="s">${esc(label(m.job_types, d.wo.job_type))} · ${esc(/^[A-Za-z]/.test(d.wo.shop_id||'') ? d.wo.shop_id : (d.wo.brand||'') + (d.wo.shop_id||''))}</span></span>${ic('chev')}</a>` : ''}
      ${b.note ? `<p class="small tx2">หมายเหตุ: ${esc(b.note)}</p>` : ''}
      <details class="hist"><summary class="sec-title" style="cursor:pointer">ประวัติกล่อง (${d.history.length})<span class="grow"></span></summary>
      <ul class="tl">${d.history.map(h=>`<li><time>${fmtDate(h.ts, true)} · ${esc(h.actor)}</time><b>${esc(KIND[h.kind]||h.kind)}</b> ${esc(h.item_name||'')}${h.qty != null && h.item_name ? ' × ' + h.qty : ''}${h.qty_after != null && h.item_name ? ` <span class="mute">(${h.qty_before}→${h.qty_after})</span>` : ''}${h.person ? ' · ' + esc(h.person) : ''}${h.from_text || h.to_text ? `<div class="small tx2">${esc(h.from_text||'')}${h.from_text && h.to_text ? ' → ' : ''}${esc(h.to_text||'')}</div>` : ''}${h.note ? `<div class="small mute">${esc(h.note)}</div>` : ''}</li>`).join('') || '<li>ยังไม่มีประวัติ</li>'}</ul></details>`;
    const qr = $('[data-qr]', s.body); if(qr) INV.renderQR(qr, INV.qrText(b.code), 76);
    $$('[data-box]', s.body).forEach(x=>x.onclick = ()=>{ if(x.dataset.box !== b.code) openBox(x.dataset.box); });
    $$('[data-item]', s.body).forEach(x=>x.onclick = ()=>itemView(b, d.items.find(i=>i.id === +x.dataset.item), load));
    $$('[data-ph]', s.body).forEach(x=>x.onclick = ()=>INV.viewPhoto(x.dataset.ph));
    $$('[data-ret]', s.body).forEach(x=>x.onclick = async ()=>{ try{ const actor = await needActor(); await api(`/inv/loans/${x.dataset.ret}/return`, { body:{ actor } }); toast('รับคืนแล้ว', 'ok'); load(); }catch(e){ fail(e); } });
    const runMore = async (a)=>{ const fake = document.createElement('button'); fake.dataset.a = a; await act(fake); };
    const act = async (x)=>{
      try{
        const a = x.dataset.a;
        if(a === 'add'){ if(await itemForm(b)) load(); }
        else if(a === 'move'){ if(await moveBox(b)) load(); }
        else if(a === 'print') INV.labelDialog([b]);
        else if(a === 'photo'){ const fs = await INV.pickFile({ multiple:true }); if(!fs || !fs.length) return; const ph = [...(b.photos||[])]; for(const f of fs) ph.push(await INV.uploadFile(f)); const actor = await needActor(); await api('/inv/boxes/' + b.id, { method:'PUT', body:{ photos: ph, actor } }); load(); }
        else if(a === 'more'){
          const k = await choose('กล่อง ' + b.code, [
            { k:'edit', t:'แก้ไขชื่อ / สภาพ / ขนาดกล่อง', i:'edit' },
            { k:'relabel', t:'เปลี่ยนแบรนด์ / สาขา (ได้รหัสใหม่)', i:'qr' },
            { k:'del', t:'ลบกล่อง (ต้องว่างก่อน)', i:'trash', danger:true, off: !!(total || d.children.length) },
          ]);
          if(k) await runMore(k);
        }
        else if(a === 'edit'){ if(await editBox(b)) load(); }
        else if(a === 'relabel'){
          const spec = await boxForm({ prefill:{ brand: b.brand === 'UN' ? 'IT' : b.brand, shop_id: b.shop_id }, title:'เปลี่ยนแบรนด์/สาขา (ได้รหัสใหม่)', submitText:'เปลี่ยนรหัส', returnSpec:true });
          if(!spec) return;
          const r = await api(`/inv/boxes/${b.id}/relabel`, { body:{ brand: spec.brand, shop_id: spec.shop_id, actor: spec.actor } });
          toast('รหัสใหม่ ' + r.code + ' (พิมพ์ฉลากใหม่ด้วย)', 'ok'); code = r.code; load();
        }
        else if(a === 'del'){ if(!await confirmBox('ลบกล่องว่าง ' + b.code + '?', 'ลบ', true)) return; const actor = await needActor(); await api(`/inv/boxes/${b.id}?actor=${encodeURIComponent(actor)}`, { method:'DELETE' }); toast('ลบแล้ว'); s.close(); }
      }catch(e){ fail(e); }
    };
    $$('[data-a]', s.body).forEach(x=>x.onclick = ()=>act(x));
  };
  await load();
  return s;
}
INV.openBox = openBox;

async function editBox(b){
  const m = await meta();
  return new Promise(res=>{
    let done = false;
    const st = { box_condition: b.box_condition, box_status: b.box_status, org_status: b.org_status };
    const s = sheet({ title:'แก้ไขกล่อง ' + b.code, body:`
      <div class="field"><span>ชื่อ</span><input data-name value="${esc(b.name||'')}"></div>
      <div class="field"><span>สภาพกล่อง</span><div class="seg" data-g="box_condition">${m.box_conditions.map(c=>`<button type="button" data-v="${c.key}">${esc(c.name)}</button>`).join('')}</div></div>
      <div class="field"><span>สถานะการจัดเก็บ</span><div class="seg" data-g="org_status">${m.org_statuses.map(c=>`<button type="button" data-v="${c.key}">${esc(c.name)}</button>`).join('')}</div></div>
      <div class="field"><span>สถานะกล่อง</span><div class="seg" data-g="box_status">${m.box_statuses.map(c=>`<button type="button" data-v="${c.key}">${esc(c.name)}</button>`).join('')}</div></div>
      <div class="f3"><div class="field"><span>กว้าง cm</span><input data-w value="${esc(b.size_w||'')}"></div><div class="field"><span>สูง cm</span><input data-h value="${esc(b.size_h||'')}"></div><div class="field"><span>ลึก cm</span><input data-d value="${esc(b.size_d||'')}"></div></div>
      <div class="field"><span>หมายเหตุ</span><textarea data-note>${esc(b.note||'')}</textarea></div>`,
      foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>บันทึก</button>`, onClose(){ if(!done) res(null); } });
    const E = s.el;
    const sync = ()=>$$('[data-g]', E).forEach(g=>$$('button', g).forEach(x=>x.classList.toggle('on', st[g.dataset.g] === x.dataset.v)));
    $$('[data-g] button', E).forEach(x=>x.onclick = ()=>{ st[x.parentElement.dataset.g] = x.dataset.v; sync(); }); sync();
    $('[data-n]', E).onclick = ()=>s.close();
    $('[data-y]', E).onclick = async ()=>{
      try{
        const n = v=>{ v = String(v||'').trim(); return v ? parseInt(v, 10) : null; };
        const actor = await needActor();
        await api('/inv/boxes/' + b.id, { method:'PUT', body: Object.assign({ name:$('[data-name]', E).value.trim(), size_w:n($('[data-w]', E).value), size_h:n($('[data-h]', E).value), size_d:n($('[data-d]', E).value), note:$('[data-note]', E).value, actor }, st) });
        done = true; toast('บันทึกแล้ว', 'ok'); res(true); s.close();
      }catch(e){ fail(e); }
    };
  });
}
INV.editBox = editBox;

// ปุ่มรหัสกล่อง (boxchip) ที่ไหนก็ได้ในหน้า → เปิดหน้าต่างกล่อง
document.addEventListener('click', e=>{
  const b = e.target.closest('.boxchip[data-box]');
  if(b && !b.closest('.sheet')){ e.preventDefault(); openBox(b.dataset.box); }
});
})();
