/* ============================================================
   inv-convert.js — ใบงาน Convert / Relocation (โหลดหลัง inv-wo.js)
   สาขาเดิม → ใหม่ · เช็กลิสต์แจ้งเปลี่ยน (J-Net, EDC, เบอร์, Router, Printer, ชื่อคอม, ชื่อกล้อง, เครื่องสแกนนิ้ว,
   Transfer Asset, ส่งเมล) แต่ละรายการมีช่อง "เดิม → ใหม่" หลายแถว
   INV.isTransfer(w)            ใบงานนี้เป็น Convert / Relocation ไหม
   INV.cvRowForm(c, ctx)        แก้รายการแจ้งเปลี่ยน 1 รายการ
   INV.mailDialog(D, ctx)       เขียนเมล To/CC ตามแบรนด์ ส่งทันทีหรือตั้งเวลา (เซิร์ฟเวอร์ส่งเอง)
   INV.branchChangeDialog(D, ctx) แก้รายชื่อสาขาของระบบรถเป็นรหัสใหม่ + บันทึกประวัติ (ทริปเก่าขึ้นวงเล็บ)
   INV.cvMailHtml(M, D, extra)  เนื้อหาเมล (HTML)
   ============================================================ */
(function(){
'use strict';
const { esc, $, $$, ic, api, meta, brandOf, label, fmtDate, toast, fail, sheet, confirmBox, needActor } = INV;

const isTransfer = (w, M)=>!!w && (M && M.transfer_types ? M.transfer_types : ['convert', 'relocation']).includes(w.job_type);
INV.isTransfer = isTransfer;
const cvSpec = (M, key)=>(M.cv_checklist || []).find(x=>x.key === key);
const oldCode = w=>(w.old_shop_id && /^[A-Za-z]/.test(w.old_shop_id)) ? w.old_shop_id : (w.old_brand || '') + (w.old_shop_id || '');
INV.oldShopCode = oldCode;
const TCLOCK = ['เครื่องสแกนนิ้ว', 'เครื่องสแกนหน้า', 'เครื่องตอกเวลา'];
const splitMails = v=>String(v || '').split(/[,;\s]+/).map(x=>x.trim()).filter(x=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const pad2 = n=>String(n).padStart(2, '0');

// สรุปสั้นบนการ์ด: "A → B" หรือ "3 รายการ"
function pairsShort(c){
  const p = (c.pairs || []).filter(x=>x.old || x.new);
  if(!p.length) return '';
  if(p.length === 1) return `${p[0].old || '?'} → ${p[0].new || '?'}`;
  return p.length + ' รายการ เดิม → ใหม่';
}
INV.cvPairsShort = pairsShort;

/* ---------- แก้รายการแจ้งเปลี่ยน 1 รายการ ---------- */
function cvRowForm(c, ctx){
  const { M, D, save } = ctx;
  const sp = cvSpec(M, c.item_key) || { old:'เดิม', new:'ใหม่' };
  const hasPairs = !!(sp.old || sp.new);
  const st = { status: c.status || '', pairs: (c.pairs || []).map(x=>({ ...x })), photos: [...(c.photos || [])] };
  if(hasPairs && !st.pairs.length) st.pairs.push({ label:'', old:'', new:'' });
  const isMail = c.item_key === 'cv_mail', isAsset = c.item_key === 'cv_asset';
  const r = sheet({ title: c.item_name, body:`
    <div class="field"><span>สถานะ</span><div class="seg" data-st>${M.cl_status.cv.map(x=>`<button type="button" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>
    ${isMail ? `<div class="warn info">${ic('doc')}<span>เซิร์ฟเวอร์ส่งเมลให้เอง ส่งทันทีหรือตั้งเวลาได้ · ผู้รับ To / CC แก้ได้ในหน้าส่งเมล และบันทึกเป็นค่าประจำแบรนด์ได้</span></div>
      <button type="button" class="btn pri block" data-mail>${ic('doc')} เขียน / ส่งเมลแจ้ง</button>
      ${mailListHtml(D.mails || [])}` : ''}
    ${isAsset ? `<p class="small tx2" style="margin:0 0 8px">ฟอร์ม Transfer Asset ของบัญชีจะเพิ่มทีหลัง ตอนนี้แนบรูปเอกสารที่เซ็นแล้วไว้ที่ "รูปถ่าย"</p>` : ''}
    ${hasPairs ? `<div class="field"><span>${esc(sp.old || 'เดิม')} → ${esc(sp.new || 'ใหม่')}</span><div class="cvpairs" data-pairs></div>
      <button type="button" class="btn sm" data-addp style="margin-top:6px;align-self:flex-start">${ic('plus')} เพิ่มแถว</button>
      ${c.item_key === 'cv_tclock' ? `<datalist id="tclk">${TCLOCK.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>` : ''}</div>` : ''}
    <div class="field"><span>รูปถ่าย</span><div class="photo-thumbs" data-ph></div><button type="button" class="btn sm" data-addph style="margin-top:6px;align-self:flex-start">${ic('cam')} ถ่าย/เลือกรูป</button></div>
    <div class="field"><span>หมายเหตุ</span><input data-note value="${esc(c.note || '')}"></div>`,
    foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>บันทึก</button>` });
  const E = r.el;
  const drawSt = ()=>$$('[data-st] button', E).forEach(b=>b.classList.toggle('on', b.dataset.v === st.status));
  $$('[data-st] button', E).forEach(b=>b.onclick = ()=>{ st.status = st.status === b.dataset.v ? '' : b.dataset.v; drawSt(); });
  const labelPh = c.item_key === 'cv_tclock' ? 'ชนิด เช่น สแกนหน้า' : c.item_key === 'cv_pc' ? 'เช่น POS 1 / Back office' : c.item_key === 'cv_cctv' ? 'เช่น CH1 หน้าร้าน' : 'ชื่อ / ตำแหน่ง (ไม่บังคับ)';
  const drawPairs = ()=>{
    const box = $('[data-pairs]', E); if(!box) return;
    box.innerHTML = st.pairs.map((p, i)=>`<div class="cvp">
      <div class="row nw"><input data-pl="${i}" value="${esc(p.label)}" placeholder="${esc(labelPh)}" ${c.item_key === 'cv_tclock' ? 'list="tclk"' : ''}><button type="button" class="icon-btn" data-px="${i}" aria-label="ลบแถว">${ic('close')}</button></div>
      <div class="cvp-on"><input data-po="${i}" value="${esc(p.old)}" placeholder="${esc(sp.old || 'เดิม')}"><span>→</span><input data-pn="${i}" value="${esc(p.new)}" placeholder="${esc(sp.new || 'ใหม่')}"></div></div>`).join('');
    $$('[data-pl]', box).forEach(x=>x.oninput = ()=>{ st.pairs[+x.dataset.pl].label = x.value; });
    $$('[data-po]', box).forEach(x=>x.oninput = ()=>{ st.pairs[+x.dataset.po].old = x.value; });
    $$('[data-pn]', box).forEach(x=>x.oninput = ()=>{ st.pairs[+x.dataset.pn].new = x.value; });
    $$('[data-px]', box).forEach(x=>x.onclick = ()=>{ st.pairs.splice(+x.dataset.px, 1); drawPairs(); });
  };
  const addp = $('[data-addp]', E);
  if(addp) addp.onclick = ()=>{ st.pairs.push({ label:'', old:'', new:'' }); drawPairs(); const l = $$('[data-po]', E).pop(); if(l) l.focus(); };
  const drawPh = ()=>{ $('[data-ph]', E).innerHTML = st.photos.map(u=>`<img src="${esc(INV.photoUrl(u))}" data-u="${esc(u)}" alt="">`).join(''); $$('[data-u]', E).forEach(i=>i.onclick = ()=>INV.viewPhoto(i.dataset.u)); };
  $('[data-addph]', E).onclick = async ()=>{ const fs = await INV.pickFile({ multiple:true }); for(const f of fs || []){ try{ st.photos.push(await INV.uploadFile(f)); drawPh(); }catch(e){ fail(e); } } };
  const mb = $('[data-mail]', E); if(mb) mb.onclick = ()=>{ r.close(); mailDialog(D, ctx); };
  bindMailList(E, ctx, ()=>r.close());
  $('[data-n]', E).onclick = ()=>r.close();
  $('[data-y]', E).onclick = async ()=>{
    const row = { id:c.id, status: st.status, photos: st.photos, note: $('[data-note]', E).value.trim() };
    if(hasPairs) row.pairs = st.pairs.filter(p=>(p.label || p.old || p.new || '').trim());
    try{ await save(row); toast('บันทึกแล้ว', 'ok'); r.close(); }catch(e){ fail(e); }
  };
  drawSt(); drawPairs(); drawPh();
}
INV.cvRowForm = cvRowForm;

/* ---------- เมล ---------- */
const MAIL_ST = { wait:'รอส่ง', sending:'กำลังส่ง', sent:'ส่งแล้ว', error:'ส่งไม่สำเร็จ', cancel:'ยกเลิกแล้ว' };
const MAIL_CLS = { wait:'wait', sending:'wait', sent:'ok', error:'bad', cancel:'mute' };
function mailListHtml(mails){
  if(!mails.length) return '';
  return `<div class="sec-title">เมลของงานนี้<span class="grow"></span></div><div class="list">${mails.map(m=>{
    const to = (()=>{ try{ return JSON.parse(m.to_list || '[]').join(', '); }catch(e){ return ''; } })();
    const when = m.status === 'sent' ? 'ส่ง ' + fmtDate(m.sent_at, true) : m.send_at ? 'ตั้งเวลา ' + fmtDate(m.send_at, true) : fmtDate(m.created_at, true);
    return `<div class="li"><span class="main"><span class="t">${esc(m.subject)}</span><span class="s">${esc(to)} · ${esc(when)}${m.error ? ' · ' + esc(m.error) : ''}</span></span>
      <span class="end"><span class="${MAIL_CLS[m.status] || ''}">${esc(MAIL_ST[m.status] || m.status)}</span>
      ${['wait', 'error'].includes(m.status) ? `<div class="row nw" style="margin-top:4px;justify-content:flex-end"><button class="btn sm" data-msend="${m.id}">ส่งเลย</button><button class="btn sm ghost" data-mcancel="${m.id}">ยกเลิก</button></div>` : ''}</span></div>`;
  }).join('')}</div>`;
}
INV.mailListHtml = mailListHtml;
function bindMailList(root, ctx, before){
  $$('[data-msend]', root).forEach(b=>b.onclick = async ()=>{
    try{ const a = await needActor(); b.disabled = true; await api(`/inv/mail/${b.dataset.msend}/send?actor=${encodeURIComponent(a)}`, { method:'POST' }); toast('ส่งเมลแล้ว', 'ok'); before && before(); ctx.reload(); }
    catch(e){ b.disabled = false; fail(e); }
  });
  $$('[data-mcancel]', root).forEach(b=>b.onclick = async ()=>{
    if(!await confirmBox('ยกเลิกเมลนี้?', 'ยกเลิกเมล', true)) return;
    try{ const a = await needActor(); await api(`/inv/mail/${b.dataset.mcancel}?actor=${encodeURIComponent(a)}`, { method:'DELETE' }); toast('ยกเลิกแล้ว'); before && before(); ctx.reload(); }
    catch(e){ fail(e); }
  });
}
INV.bindMailList = bindMailList;

function shopLine(brand, code, name){ return [code, name].filter(Boolean).join(' ') || '-'; }
function mailSubject(M, D){
  const w = D.wo, jt = label(M.job_types, w.job_type).replace(/\s*\(.*\)$/, '');
  const from = w.old_shop_id || w.old_shop_name ? shopLine(w.old_brand, oldCode(w), w.old_shop_name) + ' → ' : '';
  return `[${jt}] ${from}${shopLine(w.brand, INV.shopCode(w), w.shop_name)} (${w.wo_no})`;
}
// เนื้อหาเมล: ตาราง inline style (โปรแกรมเมลส่วนใหญ่ไม่อ่าน <style>)
function cvMailHtml(M, D, extra=''){
  const w = D.wo, br = brandOf(M, w.brand), obr = brandOf(M, w.old_brand || w.brand);
  const td = 'border:1px solid #ccc;padding:6px 8px;vertical-align:top;font-size:13px';
  const th = td + ';background:#f1ede7;text-align:left;white-space:nowrap';
  const dates = [w.set_date ? 'Set ' + fmtDate(w.set_date) : '', w.open_date ? 'Open ' + fmtDate(w.open_date) : '', w.close_date ? 'Close ' + fmtDate(w.close_date) : ''].filter(Boolean).join(' · ');
  const cv = D.checklist.filter(c=>cvSpec(M, c.item_key) && c.item_key !== 'cv_mail');
  const stColor = s=>s === 'เสร็จแล้ว' ? '#2f7d4f' : s === 'ไม่เกี่ยวข้อง' ? '#888' : '#c0701c';
  return `<div style="font-family:Tahoma,'Leelawadee UI','Prompt',Arial,sans-serif;color:#222;max-width:720px">
  ${extra ? `<p style="font-size:14px;white-space:pre-line;margin:0 0 14px">${esc(extra)}</p>` : ''}
  <h2 style="font-size:16px;margin:0 0 8px">${esc(label(M.job_types, w.job_type))} · ${esc(w.wo_no)}</h2>
  <table style="border-collapse:collapse;width:100%;margin-bottom:14px">
    <tr><th style="${th}">สาขาเดิม</th><td style="${td}">${esc(obr.name)} · <b>${esc(oldCode(w) || '-')}</b> ${esc(w.old_shop_name || '')}</td></tr>
    <tr><th style="${th}">สาขาใหม่</th><td style="${td}">${esc(br.name)} · <b>${esc(INV.shopCode(w))}</b> ${esc(w.shop_name || '')}</td></tr>
    ${dates ? `<tr><th style="${th}">วันที่</th><td style="${td}">${esc(dates)}</td></tr>` : ''}
    ${w.owner ? `<tr><th style="${th}">ผู้รับผิดชอบ</th><td style="${td}">${esc(w.owner)}</td></tr>` : ''}
    ${w.note ? `<tr><th style="${th}">หมายเหตุ</th><td style="${td}">${esc(w.note)}</td></tr>` : ''}
  </table>
  <table style="border-collapse:collapse;width:100%">
    <tr><th style="${th}">รายการ</th><th style="${th}">สถานะ</th><th style="${th}">เดิม → ใหม่ / หมายเหตุ</th></tr>
    ${cv.map(c=>`<tr><td style="${td}"><b>${esc(c.item_name)}</b></td><td style="${td};color:${stColor(c.status)};white-space:nowrap">${esc(c.status || 'ยังไม่ได้ทำ')}</td>
      <td style="${td}">${(c.pairs || []).map(p=>`<div>${p.label ? esc(p.label) + ': ' : ''}${esc(p.old || '-')} → <b>${esc(p.new || '-')}</b></div>`).join('')}${c.note ? `<div style="color:#666">${esc(c.note)}</div>` : ''}</td></tr>`).join('')}
  </table>
  <p style="font-size:11px;color:#888;margin-top:14px">ส่งจากระบบคลังอุปกรณ์ IT · IT Department</p></div>`;
}
INV.cvMailHtml = cvMailHtml;

async function mailDialog(D, ctx){
  const M = await meta(true);   // อ่านรายชื่อ To/CC ล่าสุดของแบรนด์
  const w = D.wo, br = brandOf(M, w.brand);
  const now = new Date(Date.now() + 60 * 60000);
  const defAt = `${now.getFullYear()}-${pad2(now.getMonth()+1)}-${pad2(now.getDate())}T${pad2(now.getHours())}:00`;
  let when = 'now';
  const s = sheet({ title:'ส่งเมลแจ้ง · ' + w.wo_no, wide:true, body:`
    ${M.mail_ready ? '' : `<div class="warn">${ic('alert')}<span><b>เซิร์ฟเวอร์ยังไม่ได้ตั้งค่าอีเมลผู้ส่ง</b> ตอนนี้ส่งไม่ได้ ต้องใส่บัญชีอีเมลบริษัท (SMTP) ในเซิร์ฟเวอร์ก่อน · บันทึกรายชื่อผู้รับไว้ก่อนได้</span></div>`}
    <div class="field"><span>ถึง (To) · คั่นด้วย , </span><textarea data-to rows="2" placeholder="เช่น accounting@company.com, area.manager@company.com">${esc(br.mail_to || '')}</textarea></div>
    <div class="field"><span>สำเนา (CC)</span><textarea data-cc rows="2">${esc(br.mail_cc || '')}</textarea></div>
    <button type="button" class="btn sm" data-savebr style="align-self:flex-start">${ic('check')} บันทึก To / CC เป็นค่าประจำแบรนด์ ${esc(br.name)}</button>
    <div class="field" style="margin-top:10px"><span>หัวเรื่อง</span><input data-sub value="${esc(mailSubject(M, D))}"></div>
    <div class="field"><span>ข้อความเพิ่ม (ไม่บังคับ)</span><textarea data-ex rows="3" placeholder="เช่น รบกวนดำเนินการภายในวันที่ ..."></textarea></div>
    <div class="field"><span>ส่งเมื่อไหร่</span><div class="seg" data-when><button type="button" data-w="now" class="on">ส่งทันที</button><button type="button" data-w="at">ตั้งเวลา</button></div>
      <input type="datetime-local" data-at value="${defAt}" style="margin-top:6px" hidden></div>
    <details class="hist"><summary class="sec-title" style="cursor:pointer">ดูตัวอย่างเนื้อหา<span class="grow"></span></summary><div class="mailpv" data-pv></div></details>`,
    foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y ${M.mail_ready ? '' : 'disabled'}>${ic('doc')} ส่งเมล</button>` });
  const E = s.el;
  const pv = ()=>{ $('[data-pv]', E).innerHTML = cvMailHtml(M, D, $('[data-ex]', E).value.trim()); };
  $('[data-ex]', E).addEventListener('input', pv); pv();
  $$('[data-when] button', E).forEach(b=>b.onclick = ()=>{ when = b.dataset.w; $$('[data-when] button', E).forEach(x=>x.classList.toggle('on', x === b)); $('[data-at]', E).hidden = when !== 'at'; $('[data-y]', E).innerHTML = `${ic('doc')} ${when === 'at' ? 'ตั้งเวลาส่ง' : 'ส่งเมล'}`; });
  $('[data-savebr]', E).onclick = async ()=>{
    try{ const actor = await needActor(); await api(`/inv/brands/${encodeURIComponent(br.code)}/mail`, { method:'PUT', body:{ mail_to: $('[data-to]', E).value, mail_cc: $('[data-cc]', E).value, actor } }); await meta(true); toast('บันทึกรายชื่อของ ' + br.name + ' แล้ว', 'ok'); }
    catch(e){ fail(e); }
  };
  $('[data-n]', E).onclick = ()=>s.close();
  $('[data-y]', E).onclick = async ()=>{
    const to = splitMails($('[data-to]', E).value), cc = splitMails($('[data-cc]', E).value);
    if(!to.length) return toast('ใส่อีเมลผู้รับ (To)', 'bad');
    const at = when === 'at' ? $('[data-at]', E).value : '';
    if(when === 'at' && (!at || new Date(at) <= new Date())) return toast('เลือกเวลาที่ยังไม่ถึง', 'bad');
    const y = $('[data-y]', E); y.disabled = true;
    try{
      const actor = await needActor();
      const r = await api(`/inv/wo/${w.id}/mail`, { body:{ to, cc, subject: $('[data-sub]', E).value.trim(), html: cvMailHtml(M, D, $('[data-ex]', E).value.trim()), send_at: at, actor } });
      toast(r.status === 'sent' ? 'ส่งเมลแล้ว' : 'ตั้งเวลาส่งแล้ว', 'ok'); s.close(); ctx.reload();
    }catch(e){ y.disabled = false; fail(e); ctx.reload(); }
  };
}
INV.mailDialog = mailDialog;

/* ---------- อัปเดตรายชื่อสาขา (ระบบรถ) ---------- */
const normId = v=>String(v || '').replace(/^0+(?=\d)/, '').toUpperCase();
async function branchChangeDialog(D, ctx){
  const M = await meta();
  const w = D.wo;
  const all = await api('/branches').then(r=>r.data || []);
  const ob = brandOf(M, w.old_brand || w.brand), nb = brandOf(M, w.brand);
  const groups = [...new Set(all.map(b=>b.Brand))];
  let old = all.find(b=>b.Brand === ob.branch_group && normId(b.ShopID) === normId(w.old_shop_id)) || null;
  const s = sheet({ title:'อัปเดตรายชื่อสาขา', body:`
    <p class="small tx2" style="margin-top:0">แก้แถวสาขาเดิมในระบบบันทึกการเดินรถให้เป็นรหัสใหม่ · ทริปเก่าไม่เปลี่ยน แต่จะขึ้นวงเล็บบอกรหัสปัจจุบัน และสาขาใหม่จะมีวงเล็บบอกรหัสเดิม</p>
    <div class="sec-title" style="margin-top:4px">สาขาเดิมในรายชื่อ<span class="grow"></span><button class="btn sm" data-pick>${ic('search')} เลือก</button></div>
    <div data-old></div>
    <div class="sec-title">เปลี่ยนเป็น<span class="grow"></span></div>
    <div class="f2"><div class="field"><span>กลุ่มสาขา</span><select data-g>${groups.map(g=>`<option ${g === (nb.branch_group || ob.branch_group) ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
      <div class="field"><span>รหัสสาขา (Shop ID)</span><input data-sid value="${esc(w.shop_id || '')}"></div></div>
    <div class="f2"><div class="field"><span>ตัวย่อ (Code)</span><input data-code></div>
      <div class="field"><span>ชื่อสาขา</span><input data-name value="${esc(w.shop_name || '')}"></div></div>`,
    foot:`<button class="btn" data-n>ยกเลิก</button><button class="btn pri" data-y>${ic('check')} อัปเดต</button>` });
  const E = s.el;
  const drawOld = ()=>{
    $('[data-old]', E).innerHTML = old ? `<div class="list"><div class="li"><span class="code">${esc(old.ShopID)}</span><span class="main"><span class="t">${esc(old.Name)}</span><span class="s">${esc(old.Brand)} · ${esc(old.Code)}</span></span></div></div>`
      : `<div class="warn">${ic('alert')}<span>ไม่พบสาขา ${esc(oldCode(w) || '(ยังไม่ได้ใส่สาขาเดิม)')} ในรายชื่อ · กด "เลือก" หรือกดอัปเดตเพื่อ<b>เพิ่มเป็นสาขาใหม่</b></span></div>`;
    if(old && !$('[data-code]', E).value) $('[data-code]', E).value = old.Code;
    $('[data-y]', E).innerHTML = `${ic('check')} ${old ? 'อัปเดต' : 'เพิ่มสาขาใหม่'}`;
  };
  $('[data-pick]', E).onclick = async ()=>{
    const r = await INV.pickBranch(ob.branch_group, w.old_shop_id || ''); if(!r) return;
    old = all.find(b=>b.Brand === ob.branch_group && normId(b.ShopID) === normId(r.shop_id)) || all.find(b=>normId(b.ShopID) === normId(r.shop_id)) || null;
    $('[data-code]', E).value = old ? old.Code : ''; drawOld();
  };
  $('[data-n]', E).onclick = ()=>s.close();
  $('[data-y]', E).onclick = async ()=>{
    const nv = { Brand: $('[data-g]', E).value, ShopID: $('[data-sid]', E).value.trim(), Code: $('[data-code]', E).value.trim(), Name: $('[data-name]', E).value.trim() };
    if(!nv.ShopID || !nv.Name) return toast('ใส่รหัสสาขาและชื่อ', 'bad');
    const dup = all.find(b=>b !== old && b.Brand === nv.Brand && normId(b.ShopID) === normId(nv.ShopID));
    if(dup) return toast(`รหัส ${nv.ShopID} มีอยู่แล้ว (${dup.Name})`, 'bad');
    if(!await confirmBox(old ? `เปลี่ยน ${old.ShopID} ${old.Code} ${old.Name} → ${nv.ShopID} ${nv.Code} ${nv.Name} ในรายชื่อสาขา?` : `เพิ่มสาขา ${nv.ShopID} ${nv.Code} ${nv.Name}?`, old ? 'เปลี่ยน' : 'เพิ่ม')) return;
    try{
      const actor = await needActor();
      let bid = old ? old.ID : null;
      if(old) await api('/branches/' + old.ID, { method:'PUT', body: nv });
      else { const r = await api('/branches', { body: nv }); bid = r.id || r.ID || null; }
      await api('/inv/branch-changes', { body:{ wo_id: w.id, branch_id: bid, brand_group: old ? old.Brand : ob.branch_group,
        old_shop_id: old ? old.ShopID : (w.old_shop_id || ''), old_code: old ? old.Code : '', old_name: old ? old.Name : (w.old_shop_name || ''),
        new_brand_group: nv.Brand, new_shop_id: nv.ShopID, new_code: nv.Code, new_name: nv.Name, actor } });
      INV.branchesReset && INV.branchesReset();
      toast('อัปเดตรายชื่อสาขาแล้ว', 'ok'); s.close(); ctx.reload();
    }catch(e){ fail(e); }
  };
  drawOld();
}
INV.branchChangeDialog = branchChangeDialog;
})();
