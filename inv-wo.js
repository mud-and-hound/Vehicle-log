/* ============================================================
   inv-wo.js — ใบงาน (ใช้ในหน้า คลังอุปกรณ์ IT)
   INV.woForm(w)          สร้าง / แก้ไขใบงาน
   INV.openWO(id, onDone) ดูใบงาน: ข้อมูลงาน · รายการอุปกรณ์ · เก็บเข้ากล่อง
     แตะรายการอุปกรณ์ → ป๊อปอัปรูป + ข้อมูล (แก้ไขได้จากในป๊อปอัป)
   ============================================================ */
(function(){
'use strict';
const { esc, $, $$, ic, api, meta, brandOf, boxChip, label, fmtDate, toast, fail, sheet, confirmBox, needActor } = INV;
const DONE = ['done', 'stored', 'cancel'];
INV.WO_DONE = DONE;

// รหัสสาขาที่มีตัวอักษรนำอยู่แล้ว (เช่น FF: F1032) ไม่ต้องเติมแบรนด์ซ้ำ
const shopCode = w=>(w.shop_id && /^[A-Za-z]/.test(w.shop_id)) ? w.shop_id : (w.brand || '') + (w.shop_id || '');
INV.shopCode = shopCode;
const shortDate = s=>{ if(!s) return ''; const d = new Date(String(s).slice(0,10) + 'T00:00:00'); return isNaN(d) ? s : d.getDate() + '/' + (d.getMonth()+1); };
INV.shortDate = shortDate;

// สีสถานะของแต่ละแถวอุปกรณ์: ok = เสร็จ · wait = ยังค้าง · bad = ชำรุด/หาย · mute = ยังไม่ได้ตรวจ
function clState(status, special){
  if(!status) return 'mute';
  if(['รับคืนแล้ว','ยกเลิกแล้ว','ส่งคืน HR แล้ว','ส่งคืนหน่วยงานอื่นแล้ว','ไม่มีในร้าน','ไม่เกี่ยวข้อง','ไม่ต้องยกเลิก'].includes(status)) return special === 'fp' && status === 'รับคืนแล้ว' ? 'wait' : 'ok';
  if(['ชำรุด','สูญหาย'].includes(status)) return 'bad';
  return 'wait';
}
INV.clState = clState;
function progText(c){
  if(!c) return '';
  const left = c.pending + c.unset;
  return left ? 'ค้าง ' + left : 'ครบ';
}
INV.woProg = progText;

// Adapter ของแถวอุปกรณ์: V/A + ยี่ห้อ รุ่น หัวเสียบ S/N รูป
const adInfo = c=>Object.assign({ brand:'', model:'', plug:'', serials:[], photos:[] }, (c && c.adapter_info) || {});
const adVA = c=>c.adapter_v ? c.adapter_v + 'V' + (c.adapter_a ? ' ' + c.adapter_a + 'A' : '') : '';
const adHas = c=>{ const a = adInfo(c); return !!(c.adapter_v || a.brand || a.model || a.plug || a.serials.length || a.photos.length); };
const adShort = c=>adVA(c) || (adHas(c) ? 'Adapter' : '');
const PLUGS = ['หัวกลม 5.5×2.5', 'หัวกลม 5.5×2.1', 'หัวกลม 3.5×1.35', 'Type-C', 'Micro USB', 'USB-A', 'หัว 3 ขา (DIN)', 'หัว 4 ขา (DIN)'];

/* ---------- ฟอร์มใบงาน (สร้าง / แก้ไข) ---------- */
async function woForm(w){
  const M = await meta();
  const isNew = !w;
  w = w || { job_type:'close', brand:'GD', shop_id:'', shop_name:'', title:'', set_date:'', open_date:'', close_date:'', status:'pending', owner:'', note:'', old_brand:'', old_shop_id:'', old_shop_name:'' };
  const brandOpts = cur=>M.brands.filter(b=>b.active || b.code === cur).map(b=>`<option value="${esc(b.code)}" ${b.code === cur ? 'selected' : ''}>${esc(b.code)} · ${esc(b.name)}</option>`).join('');
  const d10 = v=>v ? String(v).slice(0,10) : '';
  return new Promise(res=>{
    let done = false;
    const s = sheet({ title: isNew ? 'สร้างใบงาน' : 'แก้ไข ' + w.wo_no, body:`
      <div class="field"><span>ประเภทงาน</span><select data-f="job_type">${M.job_types.map(j=>`<option value="${j.key}" ${j.key === w.job_type ? 'selected' : ''}>${esc(j.name)}${j.collect ? ' · มีรายการเก็บอุปกรณ์' : ''}</option>`).join('')}</select></div>
      <div class="cvold" data-old hidden>
        <div class="cvold-t">สาขาเดิม</div>
        <div class="f2"><div class="field"><span>แบรนด์เดิม</span><select data-f="old_brand">${brandOpts(w.old_brand || w.brand)}</select></div>
          <div class="field"><span>รหัสสาขาเดิม</span><div class="row nw"><input data-f="old_shop_id" value="${esc(w.old_shop_id||'')}" placeholder="เช่น 0018"><button type="button" class="btn" data-pickold title="เลือกจากรายชื่อสาขา">${ic('search')}</button></div></div></div>
        <div class="field"><span>ชื่อสาขาเดิม</span><input data-f="old_shop_name" value="${esc(w.old_shop_name||'')}"></div>
        <div class="cvold-t" style="margin-top:6px">สาขาใหม่ ↓</div>
      </div>
      <div class="f2"><div class="field"><span>แบรนด์</span><select data-f="brand">${M.brands.filter(b=>b.active || b.code === w.brand).map(b=>`<option value="${esc(b.code)}" ${b.code === w.brand ? 'selected' : ''}>${esc(b.code)} · ${esc(b.name)}</option>`).join('')}</select></div>
        <div class="field"><span>รหัสสาขา</span><div class="row nw"><input data-f="shop_id" value="${esc(w.shop_id||'')}" placeholder="เช่น 1028"><button type="button" class="btn" data-pick title="เลือกจากรายชื่อสาขา">${ic('search')}</button></div></div></div>
      <div class="field"><span>ชื่อสาขา / สถานที่</span><input data-f="shop_name" value="${esc(w.shop_name||'')}"></div>
      <div class="field"><span>รายละเอียดงาน (ไม่บังคับ)</span><input data-f="title" value="${esc(w.title && w.title !== w.shop_name ? w.title : '')}" placeholder="เช่น ย้ายกล้อง CCTV"></div>
      <div class="f3"><div class="field"><span>Set</span><input type="date" data-f="set_date" value="${d10(w.set_date)}"></div><div class="field"><span>Open</span><input type="date" data-f="open_date" value="${d10(w.open_date)}"></div><div class="field"><span>Close</span><input type="date" data-f="close_date" value="${d10(w.close_date)}"></div></div>
      <div class="field"><span>ผู้รับผิดชอบ</span><div class="row nw"><input data-f="owner" value="${esc(w.owner||'')}"><button type="button" class="btn" data-owner>${ic('user')}</button></div></div>
      <div class="field"><span>หมายเหตุ</span><textarea data-f="note">${esc(w.note||'')}</textarea></div>`,
      foot:`${isNew ? '' : `<button class="btn danger" data-del>${ic('trash')}</button>`}<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>${isNew ? 'สร้างใบงาน' : 'บันทึก'}</button>`,
      onClose(){ if(!done) res(null); } });
    const E = s.el, F = k=>$(`[data-f="${k}"]`, E);
    $('[data-pick]', E).onclick = async ()=>{ const r = await INV.pickBranch(brandOf(M, F('brand').value).branch_group, F('shop_id').value); if(r){ F('shop_id').value = r.shop_id; if(r.name && !F('shop_name').value) F('shop_name').value = r.name; } };
    $('[data-pickold]', E).onclick = async ()=>{ const r = await INV.pickBranch(brandOf(M, F('old_brand').value).branch_group, F('old_shop_id').value); if(r){ F('old_shop_id').value = r.shop_id; if(r.name) F('old_shop_name').value = r.name;
      if(!F('shop_name').value && r.name) F('shop_name').value = r.name; } };
    const tog = ()=>{ $('[data-old]', E).hidden = !(M.transfer_types || []).includes(F('job_type').value); };
    F('job_type').addEventListener('change', tog); tog();
    $('[data-owner]', E).onclick = async ()=>{ const n = await INV.pickPerson('ผู้รับผิดชอบ', F('owner').value); if(n) F('owner').value = n; };
    $('[data-n]', E).onclick = ()=>s.close();
    const del = $('[data-del]', E);
    if(del) del.onclick = async ()=>{ if(!await confirmBox('ลบใบงาน ' + w.wo_no + '? (ถ้ามีของเข้ากล่องแล้วจะลบไม่ได้ ให้เปลี่ยนสถานะเป็นยกเลิก)', 'ลบ', true)) return;
      try{ const actor = await needActor(); await api(`/inv/wo/${w.id}?actor=${encodeURIComponent(actor)}`, { method:'DELETE' }); done = true; toast('ลบแล้ว'); res('deleted'); s.close(); }catch(e){ fail(e); } };
    $('[data-y]', E).onclick = async ()=>{
      try{
        const actor = await needActor();
        const body = { job_type:F('job_type').value, brand:F('brand').value, shop_id:F('shop_id').value.trim(), shop_name:F('shop_name').value.trim(), title:F('title').value.trim() || F('shop_name').value.trim(),
          set_date:F('set_date').value, open_date:F('open_date').value, close_date:F('close_date').value, status: w.status || 'pending', owner:F('owner').value.trim(), note:F('note').value, actor };
        const tr = (M.transfer_types || []).includes(body.job_type);
        Object.assign(body, { old_brand: tr ? F('old_brand').value : '', old_shop_id: tr ? F('old_shop_id').value.trim() : '', old_shop_name: tr ? F('old_shop_name').value.trim() : '' });
        if(!body.shop_name && !body.shop_id) return toast('ใส่สาขาก่อน', 'bad');
        const r = await api('/inv/wo' + (isNew ? '' : '/' + w.id), { method: isNew ? 'POST' : 'PUT', body });
        done = true; toast(isNew ? 'สร้างใบงาน ' + r.wo_no + ' แล้ว' : 'บันทึกแล้ว', 'ok'); res(isNew ? r.id : w.id); s.close();
      }catch(e){ fail(e); }
    };
  });
}
INV.woForm = woForm;

/* ---------- ดูใบงาน ---------- */
async function openWO(id, onDone){
  const M = await meta();
  const back = location.hash;
  if(history.replaceState) history.replaceState(null, '', '#wo=' + id);
  const s = sheet({ title:'ใบงาน', wide:true, body:'<div class="loading">กำลังโหลด…</div>',
    onClose(){ if(location.hash.startsWith('#wo=')) history.replaceState(null, '', back && !back.startsWith('#wo=') ? back : location.pathname); onDone && onDone(); } });
  let D = null;
  const spec = Object.fromEntries([...M.checklist, ...(M.cv_checklist || [])].map(c=>[c.key, c]));
  const specOf = c=>(spec[c.item_key] || {}).special || '';

  const render = ()=>{
    const w = D.wo, tr = INV.isTransfer(w, M);
    const cvRows = tr ? D.checklist.filter(c=>specOf(c) === 'cv') : [];
    const cl = D.checklist.filter(c=>specOf(c) !== 'cv');
    const cvLeft = cvRows.filter(c=>M.cl_pending.cv.includes(c.status)).length;
    s.setTitle(w.wo_no);
    const ready = cl.filter(c=>!c.box_id && M.cl_received.includes(c.status) && c.qty > 0);
    const left = cl.filter(c=>(M.cl_pending[specOf(c)] || M.cl_pending['']).includes(c.status)).length;
    const dates = [w.set_date ? 'Set ' + fmtDate(w.set_date) : '', w.open_date ? 'Open ' + fmtDate(w.open_date) : '', w.close_date ? 'Close ' + fmtDate(w.close_date) : ''].filter(Boolean).join(' · ');
    s.body.innerHTML = `
      <div class="wo-head" style="--b:${esc(brandOf(M, w.brand).color)}">
        <div class="grow">
          <div class="wo-shop">${esc(w.shop_name || w.title)}</div>
          <div class="small tx2"><span class="code">${esc(shopCode(w))}</span> · ${esc(label(M.job_types, w.job_type))}${w.title && w.title !== w.shop_name ? ' · ' + esc(w.title) : ''}</div>
          ${tr && (w.old_shop_id || w.old_shop_name) ? `<div class="cvfrom">เดิม <span class="code">${esc(INV.oldShopCode(w))}</span> ${esc(w.old_shop_name || '')} <b>→</b> ใหม่ <span class="code">${esc(shopCode(w))}</span> ${esc(w.shop_name || '')}</div>` : ''}
          <div class="small tx2">${dates || 'ยังไม่ระบุวันที่'}${w.owner ? ' · ' + ic('user') + ' ' + esc(w.owner) : ''}</div>
          ${w.note ? `<div class="small" style="margin-top:4px">${esc(w.note)}</div>` : ''}
          ${w.source === 'board-mock' ? `<div class="tiny mute" style="margin-top:4px">คัดลอกจากรูปกระดาน (ข้อมูลตัวอย่าง) ตรวจแล้วแก้ได้</div>` : ''}
        </div>
        <div class="col-acts"><button class="btn sm" data-edit>${ic('edit')} แก้ไข</button><button class="btn sm" data-print>${ic('print')} พิมพ์</button></div>
      </div>
      <div class="field" style="margin-top:10px"><span>สถานะงาน</span><select data-status>${M.wo_statuses.map(x=>`<option value="${x.key}" ${x.key === w.status ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      ${tr ? `
        <div class="sec-title">แจ้งเปลี่ยน${w.job_type === 'relocation' ? ' / ย้ายร้าน' : ' (Convert)'} · ${cvRows.length ? (cvLeft ? `<span class="wait">ค้าง ${cvLeft}</span>` : '<span class="ok">ครบ</span>') : ''}<span class="grow"></span></div>
        ${cvRows.length ? `<div class="witems">${cvRows.map(c=>cvCard(c)).join('')}</div>` : `<div class="warn info">${ic('list')}<span>ยังไม่มีเช็กลิสต์แจ้งเปลี่ยน <button class="btn sm" data-init style="margin-left:6px">สร้างเช็กลิสต์</button></span></div>`}
        <div class="row" style="margin-top:8px">
          <button class="btn" data-brch>${ic('map')} อัปเดตรายชื่อสาขา</button>
          <button class="btn" data-mail2>${ic('doc')} ส่งเมลแจ้ง</button>
        </div>
        ${(D.branch_changes || []).length ? `<div class="tiny tx2" style="margin-top:6px">${D.branch_changes.map(b=>`อัปเดตรายชื่อสาขาแล้ว ${fmtDate(b.changed_at, true)}: ${esc(b.old_shop_id)} ${esc(b.old_code)} ${esc(b.old_name)} → ${esc(b.new_shop_id)} ${esc(b.new_code)} ${esc(b.new_name)}`).join('<br>')}</div>` : ''}
        ${INV.mailListHtml(D.mails || [])}` : ''}
      ${cl.length ? `
        <div class="sec-title">${tr ? 'อุปกรณ์เก็บคืน' : 'อุปกรณ์ในงานนี้'} · ${left ? `<span class="wait">ค้าง ${left}</span>` : '<span class="ok">ครบ</span>'}<span class="grow"></span></div>
        <p class="tiny tx2" style="margin:0 0 6px">แตะรายการเพื่อดูรูปและข้อมูล · ใส่สถานะ / S/N / รูป ได้ในนั้น</p>
        <div class="witems">${cl.map(c=>itemCard(c)).join('')}</div>
        <div class="row" style="margin-top:10px">
          <button class="btn" data-addrow>${ic('plus')} เพิ่มอุปกรณ์</button>
          <span class="grow"></span>
          <button class="btn pri" data-tobox ${ready.length ? '' : 'disabled'} title="ของที่รับคืนแล้วแต่ยังไม่ได้ใส่กล่อง">${ic('box')} เก็บเข้ากล่อง (${ready.length})</button>
        </div>`
      : `<div class="warn info" style="margin-top:14px">${ic('list')}<span>งานนี้ยังไม่มีรายการอุปกรณ์ <button class="btn sm" data-init style="margin-left:6px">สร้างรายการอุปกรณ์มาตรฐาน</button> <button class="btn sm" data-addrow>${ic('plus')} เพิ่มเอง</button></span></div>`}
      ${D.boxes.length ? `<div class="sec-title">กล่องของงานนี้<span class="grow"></span></div><div class="list">${D.boxes.map(b=>`<button class="li" data-open="${esc(b.code)}">${INV.boxTag(M, b)}<span class="main"><span class="t">${esc(b.name||'')}</span><span class="s">${esc(b.location)}</span></span>${ic('chev')}</button>`).join('')}</div>` : ''}
      <details class="hist"><summary class="sec-title" style="cursor:pointer">ประวัติ (${D.history.length})<span class="grow"></span></summary>
      <ul class="tl">${D.history.map(h=>`<li><time>${fmtDate(h.ts, true)} · ${esc(h.actor)}</time>${esc(INV.KIND[h.kind]||h.kind)} ${esc(h.item_name||'')}${h.qty != null && h.item_name ? ' × ' + h.qty : ''}${h.box_code ? ' → ' + esc(h.box_code) : ''}${h.from_text && h.kind === 'wo_status' ? ` <span class="mute">(${esc(label(M.wo_statuses, h.from_text))} → ${esc(label(M.wo_statuses, h.to_text))})</span>` : ''}${h.note ? `<div class="small mute">${esc(h.note)}</div>` : ''}</li>`).join('') || '<li>ยังไม่มี</li>'}</ul></details>`;
    const B = s.body;
    $$('[data-open]', B).forEach(x=>x.onclick = ()=>INV.openBox(x.dataset.open));
    $('[data-print]', B).onclick = ()=>INV.woPrintDialog(D);
    $('[data-edit]', B).onclick = async ()=>{ const r = await woForm(w); if(r === 'deleted') s.close(); else if(r) reload(); };
    $('[data-status]', B).onchange = async e=>{
      try{ const actor = await needActor(); await api('/inv/wo/' + w.id, { method:'PUT', body:{ job_type:w.job_type, brand:w.brand, shop_id:w.shop_id, shop_name:w.shop_name, title:w.title,
        set_date:w.set_date || '', open_date:w.open_date || '', close_date:w.close_date || '', status:e.target.value, owner:w.owner, note:w.note, actor } }); toast('เปลี่ยนสถานะแล้ว', 'ok'); reload(); }
      catch(err){ e.target.value = w.status; fail(err); }
    };
    const init = $('[data-init]', B); if(init) init.onclick = async ()=>{ try{ const actor = await needActor(); await api(`/inv/wo/${w.id}/checklist/init?actor=${encodeURIComponent(actor)}`, { method:'POST' }); reload(); }catch(e){ fail(e); } };
    $$('[data-row]', B).forEach(x=>x.onclick = ()=>itemView(cl.find(c=>c.id === +x.dataset.row)));
    const ctx = { M, D, save, reload };
    $$('[data-cvrow]', B).forEach(x=>x.onclick = ()=>INV.cvRowForm(cvRows.find(c=>c.id === +x.dataset.cvrow), ctx));
    const bc = $('[data-brch]', B); if(bc) bc.onclick = ()=>INV.branchChangeDialog(D, ctx).catch(fail);
    const m2 = $('[data-mail2]', B); if(m2) m2.onclick = ()=>INV.mailDialog(D, ctx).catch(fail);
    if(tr) INV.bindMailList(B, ctx);
    $$('[data-addrow]', B).forEach(x=>x.onclick = ()=>rowForm(null));
    const tb = $('[data-tobox]', B); if(tb) tb.onclick = ()=>toBox(ready);
  };

  // การ์ดรายการแจ้งเปลี่ยน: ชื่อ · เดิม → ใหม่ · สถานะ
  function cvCard(c){
    const st = !c.status ? 'mute' : c.status === 'เสร็จแล้ว' || c.status === 'ไม่เกี่ยวข้อง' ? 'ok' : 'wait';
    const sub = [esc(INV.cvPairsShort(c)), c.photos.length ? c.photos.length + ' รูป' : '', esc(c.note || '')].filter(Boolean).join(' · ');
    return `<button type="button" class="wi cv" data-cvrow="${c.id}">
      <span class="main"><span class="t">${esc(c.item_name)}</span><span class="s">${sub || '&nbsp;'}</span></span>
      <span class="end"><span class="cl-st cl-${st}">${esc(c.status || 'ยังไม่ได้ทำ')}</span></span></button>`;
  }

  // การ์ด 1 รายการอุปกรณ์: รูปย่อ · ชื่อ · จำนวน/S/N · สถานะ
  function itemCard(c){
    const sp = specOf(c), st = clState(c.status, sp);
    const ph = (c.photos || [])[0];
    const sub = [
      c.qty || c.expected_qty != null ? `ได้ ${c.qty || 0}${c.expected_qty != null ? ' / ' + c.expected_qty : ''}` : '',
      c.serials.length ? 'S/N ' + c.serials.length : (c.qty && !sp ? '<span class="wait">ยังไม่มี S/N</span>' : ''),
      esc(adShort(c)),
      (c.photos || []).length > 1 ? (c.photos.length + ' รูป') : '',
    ].filter(Boolean).join(' · ');
    return `<button type="button" class="wi${c.box_id ? ' boxed' : ''}" data-row="${c.id}">
      <span class="th">${ph ? `<img src="${esc(INV.photoUrl(ph))}" alt="" loading="lazy">` : ic('img')}</span>
      <span class="main"><span class="t">${esc(c.item_name)}</span><span class="s">${sub || '&nbsp;'}</span></span>
      <span class="end"><span class="cl-st cl-${st}">${esc(c.status || 'ยังไม่ตรวจ')}</span>${c.box_code ? `<span class="tiny mono tx2">${esc(c.box_code)}</span>` : ''}</span>
    </button>`;
  }

  /* ป๊อปอัปดูรายการ: รูป + ข้อมูล */
  function itemView(c){
    const sp = specOf(c), st = clState(c.status, sp);
    const photos = c.photos || [];
    const v = sheet({ title: c.item_name, body:`
      ${photos.length ? `<div class="gallery${photos.length === 1 ? ' one' : ''}">${photos.map(u=>`<img src="${esc(INV.photoUrl(u))}" data-ph="${esc(u)}" alt="รูป ${esc(c.item_name)}">`).join('')}</div>`
        : `<div class="nophoto">${ic('img')}<span>ยังไม่มีรูป · กด "รูป" ด้านล่างเพื่อถ่ายเพิ่ม</span></div>`}
      <dl class="kv" style="margin-top:12px">
        <dt>สถานะ</dt><dd><span class="cl-st cl-${st}">${esc(c.status || 'ยังไม่ได้ตรวจ')}</span></dd>
        ${sp === 'jnet' || sp === 'tel' ? '' : `<dt>จำนวน</dt><dd>ได้ <b>${c.qty || 0}</b>${c.expected_qty != null ? ` จากที่คาด ${c.expected_qty}` : ''}</dd>
        <dt>S/N</dt><dd>${c.serials.length ? c.serials.map(x=>`<div class="code">${esc(x)}</div>`).join('') : '<span class="mute">ยังไม่มี</span>'}</dd>`}
        ${adHas(c) ? (()=>{ const a = adInfo(c); return `<dt>Adapter</dt><dd>
          ${adVA(c) ? `<b>${esc(adVA(c))}</b>` : ''}
          ${[a.brand, a.model].filter(Boolean).length ? `<div>${esc([a.brand, a.model].filter(Boolean).join(' · '))}</div>` : ''}
          ${a.plug ? `<div class="small tx2">${/^หัว/.test(a.plug) ? "" : "หัว "}${esc(a.plug)}</div>` : ''}
          ${a.serials.length ? `<div class="small tx2" style="margin-top:4px">S/N Adapter</div>${a.serials.map(x=>`<div class="code">${esc(x)}</div>`).join('')}` : ''}
          ${a.photos.length ? `<div class="photo-thumbs" style="margin-top:6px">${a.photos.map(u=>`<img src="${esc(INV.photoUrl(u))}" data-ph="${esc(u)}" alt="รูป Adapter">`).join('')}</div>` : ''}
        </dd>`; })() : ''}
        ${c.box_code ? `<dt>เก็บที่กล่อง</dt><dd><button class="btn sm" data-box2="${esc(c.box_code)}">${ic('box')} ${esc(c.box_code)}</button></dd>` : ''}
        ${c.note ? `<dt>หมายเหตุ</dt><dd>${esc(c.note)}</dd>` : ''}
        ${c.updated_by ? `<dt>แก้ล่าสุด</dt><dd class="small tx2">${esc(c.updated_by)}${c.updated_at ? ' · ' + fmtDate(c.updated_at, true) : ''}</dd>` : ''}
      </dl>`,
      foot:`<button class="btn" data-photo>${ic('cam')} รูป</button><button class="btn pri" data-edit2>${ic('edit')} ${c.box_id ? 'ดู / แก้ไข' : 'แก้ไข · ใส่ S/N'}</button>` });
    $$('[data-ph]', v.el).forEach(x=>x.onclick = ()=>INV.viewPhoto(x.dataset.ph));
    const bx = $('[data-box2]', v.el); if(bx) bx.onclick = ()=>INV.openBox(bx.dataset.box2);
    $('[data-photo]', v.el).onclick = async ()=>{
      try{
        const fs = await INV.pickFile({ multiple:true }); if(!fs || !fs.length) return;
        const add = []; for(const f of fs) add.push(await INV.uploadFile(f));
        await save({ id:c.id, photos:[...photos, ...add] }); toast('เพิ่มรูปแล้ว', 'ok');
        v.close(); itemView(D.checklist.find(x=>x.id === c.id));
      }catch(e){ fail(e); }
    };
    $('[data-edit2]', v.el).onclick = ()=>{ v.close(); rowForm(c); };
  }

  const reload = async ()=>{ try{ D = await api('/inv/wo/' + id); render(); }catch(e){ s.body.innerHTML = `<div class="empty"><b>${esc(e.message)}</b></div>`; } };
  const save = async (row)=>{ const actor = await needActor(); D = await api(`/inv/wo/${id}/checklist`, { method:'PUT', body:{ rows:[row], actor } }); render(); };

  /* แก้ 1 รายการ (สถานะ จำนวน Adapter S/N รูป) */
  function rowForm(c){
    const isNew = !c;
    const sp = c ? specOf(c) : '';
    const hasAd = c ? ((spec[c.item_key] || {}).adapter ?? true) : true;
    const st = { status: c ? c.status : 'รับคืนแล้ว', serials: c ? [...c.serials] : [], photos: c ? [...c.photos] : [] };
    const ad = adInfo(c); ad.serials = [...ad.serials]; ad.photos = [...ad.photos];
    const locked = c && c.box_id;
    const r = sheet({ title: isNew ? 'เพิ่มอุปกรณ์' : c.item_name, body:`
      ${locked ? `<div class="warn okk">${ic('check')}<span>เก็บเข้ากล่อง ${esc(c.box_code)} แล้ว — แก้ S/N / จำนวน ที่หน้ากล่องแทน</span></div>` : ''}
      ${isNew ? `<div class="field"><span>ชื่ออุปกรณ์</span><input data-name placeholder="เช่น Printer ใบเสร็จ"></div>` : ''}
      <div class="field"><span>สถานะ</span><div class="seg" data-st>${(M.cl_status[sp] || M.cl_status['']).map(x=>`<button type="button" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>
      ${sp === 'jnet' || sp === 'tel' ? '' : `
      <div class="f2"><div class="field"><span>จำนวนที่คาดว่าจะเก็บ</span><input data-exp inputmode="numeric" value="${c && c.expected_qty != null ? c.expected_qty : ''}" placeholder="ไม่ทราบ"></div>
      <div class="field"><span>จำนวนที่ได้จริง</span><div class="stepper"><button type="button" data-d="-1">−</button><input data-qty inputmode="numeric" value="${c ? c.qty : 1}"><button type="button" data-d="1">+</button></div></div></div>
      ${hasAd ? `<div class="adgrp"><div class="adgrp-t">Adapter</div>
        <div class="f2"><div class="field"><span>V</span><input data-av inputmode="decimal" value="${esc(c ? c.adapter_v : '')}" placeholder="เช่น 12"></div><div class="field"><span>A</span><input data-aa inputmode="decimal" value="${esc(c ? c.adapter_a : '')}" placeholder="เช่น 2"></div></div>
        <div class="f2"><div class="field"><span>ยี่ห้อ</span><input data-abr value="${esc(ad.brand)}" placeholder="เช่น Delta"></div><div class="field"><span>รุ่น</span><input data-amo value="${esc(ad.model)}" placeholder="เช่น ADP-40KD"></div></div>
        <div class="field"><span>หัวเสียบ</span><input data-apl list="adPlugs" value="${esc(ad.plug)}" placeholder="เลือกหรือพิมพ์ เช่น หัวกลม 5.5×2.5"><datalist id="adPlugs">${PLUGS.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></div>
        <div class="field"><span>S/N Adapter · <b data-asnc></b></span><div class="snlist" data-asns></div>
          <div class="row" style="margin-top:6px"><button type="button" class="btn sm" data-aaddsn>${ic('sn')} สแกน / ถ่ายรูป / พิมพ์ S/N Adapter</button></div></div>
        <div class="field"><span>รูป Adapter</span><div class="photo-thumbs" data-aph></div><button type="button" class="btn sm" data-aaddph style="margin-top:6px;align-self:flex-start">${ic('cam')} ถ่าย/เลือกรูป Adapter</button></div>
      </div>` : ''}
      <div class="field"><span>Serial Number · <b data-snc></b></span><div class="snlist" data-sns></div>
        <div class="row" style="margin-top:6px"><button type="button" class="btn" data-addsn>${ic('sn')} สแกน / ถ่ายรูป / พิมพ์ S/N</button></div>
        <div class="hint">ยังไม่มีเวลาอ่าน S/N ก็บันทึกไปก่อน แล้วกลับมาเพิ่มทีหลังได้</div></div>`}
      <div class="field"><span>รูปถ่าย</span><div class="photo-thumbs" data-ph></div><button type="button" class="btn sm" data-addph style="margin-top:6px;align-self:flex-start">${ic('cam')} ถ่าย/เลือกรูป</button></div>
      <div class="field"><span>หมายเหตุ</span><input data-note value="${esc(c ? c.note : '')}"></div>`,
      foot:`${isNew || c.item_key !== 'other' || locked ? '' : `<button class="btn danger" data-del>${ic('trash')}</button>`}<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y ${locked ? 'disabled' : ''}>บันทึก</button>` });
    const E = r.el;
    const qtyEl = $('[data-qty]', E);
    const drawSt = ()=>$$('[data-st] button', E).forEach(b=>b.classList.toggle('on', b.dataset.v === st.status));
    const drawSn = ()=>{
      const box = $('[data-sns]', E); if(!box) return;
      $('[data-snc]', E).textContent = `${st.serials.length} / ${qtyEl ? qtyEl.value || 0 : '-'}`;
      box.innerHTML = st.serials.map((x, i)=>`<div class="snrow"><span class="code">${esc(x)}</span><button type="button" class="icon-btn" data-snx="${i}" aria-label="ลบ">${ic('close')}</button></div>`).join('');
      $$('[data-snx]', box).forEach(b=>b.onclick = ()=>{ st.serials.splice(+b.dataset.snx, 1); drawSn(); });
    };
    const drawPh = ()=>{ $('[data-ph]', E).innerHTML = st.photos.map(u=>`<img src="${esc(INV.photoUrl(u))}" data-u="${esc(u)}" alt="">`).join(''); $$('[data-u]', E).forEach(i=>i.onclick = ()=>INV.viewPhoto(i.dataset.u)); };
    $$('[data-st] button', E).forEach(b=>b.onclick = ()=>{ st.status = b.dataset.v; drawSt(); });
    $$('[data-d]', E).forEach(b=>b.onclick = ()=>{ qtyEl.value = Math.max(0, (+qtyEl.value||0) + (+b.dataset.d)); drawSn(); });
    if(qtyEl) qtyEl.addEventListener('input', drawSn);
    const addsn = $('[data-addsn]', E);
    if(addsn) addsn.onclick = async ()=>{
      const name = c ? c.item_name : ($('[data-name]', E).value || '');
      while(true){
        const v = await INV.snInput({ title:'S/N ' + name + ' #' + (st.serials.length + 1), itemName: name });
        if(!v || !v.serial) break;
        if(st.serials.includes(v.serial)){ toast('S/N นี้ใส่ไปแล้ว', 'bad'); continue; }
        st.serials.push(v.serial);
        if(v.image && !st.photos.includes(v.image)) st.photos.push(v.image);
        if(qtyEl && +qtyEl.value < st.serials.length) qtyEl.value = st.serials.length;
        drawSn(); drawPh();
        if(!qtyEl || st.serials.length >= +qtyEl.value) break;
        if(!await confirmBox(`ได้ ${st.serials.length}/${qtyEl.value} แล้ว — อ่าน S/N เครื่องถัดไปเลยไหม?`, 'อ่านต่อ')) break;
      }
    };
    const drawAd = ()=>{
      const box = $('[data-asns]', E); if(!box) return;
      $('[data-asnc]', E).textContent = `${ad.serials.length} / ${qtyEl ? qtyEl.value || 0 : '-'}`;
      box.innerHTML = ad.serials.map((x, i)=>`<div class="snrow"><span class="code">${esc(x)}</span><button type="button" class="icon-btn" data-asnx="${i}" aria-label="ลบ">${ic('close')}</button></div>`).join('');
      $$('[data-asnx]', box).forEach(b=>b.onclick = ()=>{ ad.serials.splice(+b.dataset.asnx, 1); drawAd(); });
      const ph = $('[data-aph]', E);
      ph.innerHTML = ad.photos.map((u, i)=>`<span class="adph"><img src="${esc(INV.photoUrl(u))}" data-au="${esc(u)}" alt=""><button type="button" class="icon-btn" data-aphx="${i}" aria-label="ลบรูป">${ic('close')}</button></span>`).join('');
      $$('[data-au]', ph).forEach(i=>i.onclick = ()=>INV.viewPhoto(i.dataset.au));
      $$('[data-aphx]', ph).forEach(b=>b.onclick = ()=>{ ad.photos.splice(+b.dataset.aphx, 1); drawAd(); });
    };
    if(qtyEl) qtyEl.addEventListener('input', drawAd);
    const aaddsn = $('[data-aaddsn]', E);
    if(aaddsn) aaddsn.onclick = async ()=>{
      const name = 'Adapter ' + (c ? c.item_name : ($('[data-name]', E).value || ''));
      while(true){
        const v = await INV.snInput({ title:'S/N ' + name + ' #' + (ad.serials.length + 1), itemName: name });
        if(!v || !v.serial) break;
        if(ad.serials.includes(v.serial)){ toast('S/N นี้ใส่ไปแล้ว', 'bad'); continue; }
        ad.serials.push(v.serial);
        if(v.image && !ad.photos.includes(v.image)) ad.photos.push(v.image);
        drawAd();
        if(!qtyEl || ad.serials.length >= +qtyEl.value) break;
        if(!await confirmBox(`Adapter ได้ ${ad.serials.length}/${qtyEl.value} แล้ว — อ่าน S/N ตัวถัดไปเลยไหม?`, 'อ่านต่อ')) break;
      }
    };
    const aaddph = $('[data-aaddph]', E);
    if(aaddph) aaddph.onclick = async ()=>{ const fs = await INV.pickFile({ multiple:true }); for(const f of fs||[]){ try{ ad.photos.push(await INV.uploadFile(f)); drawAd(); }catch(e){ fail(e); } } };
    $('[data-addph]', E).onclick = async ()=>{ const fs = await INV.pickFile({ multiple:true }); for(const f of fs||[]){ try{ st.photos.push(await INV.uploadFile(f)); drawPh(); }catch(e){ fail(e); } } };
    $('[data-n]', E).onclick = ()=>r.close();
    const del = $('[data-del]', E);
    if(del) del.onclick = async ()=>{ if(!await confirmBox('ลบรายการ ' + c.item_name + '?', 'ลบ', true)) return; try{ await save({ id:c.id, delete:true }); r.close(); }catch(e){ fail(e); } };
    $('[data-y]', E).onclick = async ()=>{
      const row = { id: c ? c.id : null, status: st.status, photos: st.photos, note: $('[data-note]', E).value.trim() };
      if(isNew){ row.item_name = $('[data-name]', E).value.trim(); if(!row.item_name) return toast('ใส่ชื่ออุปกรณ์', 'bad'); }
      if(qtyEl){
        row.qty = Math.max(0, parseInt(qtyEl.value, 10) || 0);
        const ex = $('[data-exp]', E).value.trim(); row.expected_qty = ex === '' ? null : Math.max(0, parseInt(ex, 10) || 0);
        row.serials = st.serials;
        if(st.serials.length > row.qty) return toast(`มี S/N ${st.serials.length} ตัว แต่จำนวน ${row.qty} — แก้จำนวนก่อน`, 'bad');
        const v = $('[data-av]', E), a = $('[data-aa]', E);
        if(v){
          row.adapter_v = v.value.trim(); row.adapter_a = a.value.trim();
          row.adapter_info = { brand: $('[data-abr]', E).value.trim(), model: $('[data-amo]', E).value.trim(), plug: $('[data-apl]', E).value.trim(), serials: ad.serials, photos: ad.photos };
          if(ad.serials.length > row.qty) return toast(`มี S/N Adapter ${ad.serials.length} ตัว แต่จำนวน ${row.qty} — แก้จำนวนก่อน`, 'bad');
        }
      }
      try{ await save(row); toast('บันทึกแล้ว', 'ok'); r.close(); }catch(e){ fail(e); }
    };
    drawSt(); drawSn(); drawPh(); drawAd();
  }

  /* เก็บของที่รับคืนเข้ากล่อง */
  function toBox(ready){
    const w = D.wo;
    const t = sheet({ title:'เก็บเข้ากล่อง', body:`
      <p class="small tx2" style="margin-top:0">เลือกรายการที่จะใส่กล่องเดียวกัน · ของที่มี S/N จะแยกบันทึกทีละเครื่อง · Adapter แยกเป็นอีกรายการ</p>
      <div class="list">${ready.map(c=>`<label class="li" style="cursor:pointer"><input type="checkbox" data-c="${c.id}" checked style="width:auto">
        <span class="main"><span class="t">${esc(c.item_name)} × ${c.qty}</span><span class="s">${esc(c.status)}${c.serials.length ? ' · S/N ' + c.serials.length : ''}${adHas(c) ? ' · Adapter ' + esc(adVA(c)) : ''}</span></span></label>`).join('')}</div>
      <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:12px">
        <button class="btn pri" data-new>${ic('plus')} กล่องใหม่ (${esc(w.brand)}-${esc(w.shop_id || '0000')}-…)</button>
        <button class="btn" data-old>${ic('box')} ใส่กล่องที่มีอยู่</button>
      </div>` });
    const rows = ()=>$$('[data-c]', t.el).filter(x=>x.checked).map(x=>+x.dataset.c);
    const go = async (body)=>{
      try{ const r = await api(`/inv/wo/${w.id}/to-box`, { body }); toast(`ใส่ ${r.box_code} แล้ว (${r.added} รายการ)`, 'ok'); t.close(); await reload(); INV.openBox(r.box_code); }
      catch(e){ fail(e); }
    };
    $('[data-new]', t.el).onclick = async ()=>{
      const sel = rows(); if(!sel.length) return toast('เลือกรายการก่อน', 'bad');
      const brand = M.brands.some(b=>b.code === w.brand) ? w.brand : 'UN';
      const spec2 = await INV.boxForm({ prefill:{ brand, shop_id: w.shop_id || '0000', shop_name: w.shop_name, name: `${label(M.job_types, w.job_type)} ${shopCode(w)} ${w.shop_name}`.trim(), org_status:'processing', wo_id: w.id },
        title:'กล่องใหม่สำหรับ ' + w.wo_no, submitText:'สร้างกล่องและใส่ของ', returnSpec:true });
      if(spec2) go({ rows: sel, box:'', new_box: spec2, actor: spec2.actor });
    };
    $('[data-old]', t.el).onclick = async ()=>{
      const sel = rows(); if(!sel.length) return toast('เลือกรายการก่อน', 'bad');
      const b = await INV.pickBox('ใส่กล่องไหน'); if(!b) return;
      try{ const actor = await needActor(); go({ rows: sel, box: String(b.id), actor }); }catch(e){ fail(e); }
    };
  }
  await reload();
  return s;
}
INV.openWO = openWO;
})();
