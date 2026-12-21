// Small-service transaction tools, with authorization enforced again by the API.
let serviceSettings = [];
let serviceSettingsEditing = false;
let savingServiceSettings = false;
let backupStatusBusy = false;
let latestBackup = null;
const SERVICE_TYPES = ['Outline','Proposal','Pendadaran','Skripsi Jurnal','Pergantian Pembimbing'];
function serviceSetting(type) {
    return serviceSettings.find(s => s.type === type) || {type, enabled:true, open:'', close:'', adminDays:3, studentDays:7};
}
function serviceAvailability(type) {
    const setting = serviceSetting(type);
    const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const academicReason=window.IPCOSAcademic?.reason(type);if(academicReason)return academicReason;
    if (!setting.enabled) return setting.open && today < setting.open ? `${uxText('Ditutup sementara. Dibuka kembali','Temporarily closed. Reopens')} ${formatDate(setting.open)} (WIB, UTC+7).` : uxText('Layanan sedang ditutup oleh admin.', 'This service is currently closed by admin.');
    if (setting.open && today < setting.open) return `${uxText('Pendaftaran dibuka','Registration opens')} ${formatDate(setting.open)} (WIB, UTC+7).`;
    if (setting.close && today > setting.close) return `${uxText('Periode pendaftaran berakhir','Registration closed on')} ${formatDate(setting.close)} (WIB, UTC+7).`;
    return '';
}
function activeSameType(type) {
    return readStoredJSON(sessionStorage,'ipcos_registrations',[]).find(r => isStudentOwner(r) && r.jenis === type && ['pending','revision','resubmitted'].includes(String(r.status).trim().toLowerCase()));
}
function refreshServiceAvailability() {
    const banner = document.getElementById('service-availability');
    if (!banner) return;
    const type = document.getElementById('reg-jenis-utama').value;
    const existing = currentUser.role === 'mhs' && type && activeSameType(type);
    const reason = type ? serviceAvailability(type) : '';
    banner.hidden = !type;
    banner.innerHTML = existing ? `<strong>${uxText('Pengajuan Anda masih berjalan:', 'Your request is still active:')} ${escapeHtml(systemText(type))}.</strong><p>${uxText('Lanjutkan pengajuan tersebut agar dokumen dan riwayat tetap dalam satu tempat.', 'Continue the existing request to keep documents and history in one place.')}</p><button type="button" class="btn-primary" data-case-id="${escapeHtml(existing.id)}">${uxText('Lanjutkan Pengajuan','Continue request')}</button>`
        : reason ? `<strong>${escapeHtml(reason)}</strong><p>${uxText('Revisi pengajuan yang sudah masuk tetap dapat dilanjutkan.', 'You can still submit corrections for existing requests.')}</p>`
        : `<strong>${uxText('Pendaftaran dibuka','Registration is open')}</strong>${serviceSetting(type).close ? `<p>${uxText('Batas pengiriman:', 'Submission deadline:')} ${escapeHtml(formatDate(serviceSetting(type).close))}, ${uxText('23.59','23:59')} WIB (UTC+7).</p>` : ''}`;
    const review = document.getElementById('btn-review-registration');
    if (review && !isSubmittingRegistration) review.disabled = !!(existing || reason);
    renderAcademicStages();
    renderRegistrationReadiness();
}
function registrationServiceAllowed() {
    const type = document.getElementById('reg-jenis-utama').value;
    const existing = activeSameType(type);
    if (existing) { refreshServiceAvailability(); openCaseDetail(existing.id); return false; }
    const reason = serviceAvailability(type);
    if (reason) { refreshServiceAvailability(); showToast(reason,'error'); return false; }
    return true;
}
function caseWaiting(item) {
    const status=String(item.status).toLowerCase();
    if (!['pending','revision','resubmitted'].includes(status)) return null;
    let logs=[]; try { logs=JSON.parse(item.note || '[]'); } catch (_) {}
    const last=Array.isArray(logs) ? logs.slice().reverse().find(log => log.status === item.status || (status==='revision' ? log.role==='admin' : log.role==='mhs')) : null;
    const start=displayDate(last?.time || item.date).getTime();
    const days=Number.isFinite(start) ? Math.max(0,Math.floor((Date.now()-start)/86400000)) : 0;
    const target=Number(serviceSetting(item.jenis)[status==='revision'?'studentDays':'adminDays']);
    // A request is late only after its whole target has passed; students and admins share this rule.
    return {days,target,overdue:days>target,late:Math.max(0,days-target),role:status==='revision'?'mahasiswa':'admin'};
}
// "When?" answered inline: wait so far against the admin-configured target.
function caseWaitHtml(item) {
    const wait=caseWaiting(item);
    if (!wait) return '';
    const days=n=>n+' '+uxText('hari',n===1?'day':'days');
    const status=String(item.status).toLowerCase();
    if (currentUser.role==='admin') return `<p class="request-wait${wait.overdue?' overdue':''}" data-wait-days="${wait.days}"><strong>${wait.days?days(wait.days):uxText('Hari ini','Today')}</strong>${wait.overdue?' · '+days(wait.late)+' '+uxText('lewat target','past target')+' ('+uxText('target ','target ')+days(wait.target)+')':''}</p>`;
    const since=status==='revision'?(wait.days?uxText('Revisi diminta ','Corrections requested ')+days(wait.days)+uxText(' lalu',' ago'):uxText('Revisi diminta hari ini','Corrections requested today')):wait.days?uxText('Sudah menunggu ','Waiting for ')+days(wait.days):uxText('Masuk hari ini','Received today');
    const late=wait.overdue;
    const usual=status==='revision'?(late?uxText('sudah lewat dari saran ','past the suggested ')+days(wait.target)+uxText(', kirim secepatnya',', send it as soon as you can'):uxText('disarankan dikirim dalam ','suggested within ')+days(wait.target)):late?uxText('lebih lama dari biasanya (','longer than the usual ')+days(wait.target)+uxText(')',''):uxText('biasanya diproses dalam ','usually processed within ')+days(wait.target);
    return `<p class="request-wait"${late?' data-wait-late':''}>${since} · ${usual}</p>`;
}
// Defense requests sent before per-document uploads hold one archive labelled "Berkas Pendadaran".
function caseDocumentOptions(item) {
    const base=registrationSpecs(item.jenis).map(([,label])=>label);
    if(item.jenis!=='Pendadaran')return base;
    let stored=[];try{stored=(JSON.parse(item.note||'[]')||[]).flatMap(log=>Array.isArray(log?.documents)?log.documents:[]).map(doc=>String(doc?.label||''));}catch(_){}
    return stored.concat(getCaseFiles(item).map(file=>file.label)).includes('Berkas Pendadaran')?['Berkas Pendadaran']:base;
}
const revisionAssociations=new WeakMap();
function renderRevisionAssociations() {
    const item=currentCase(), input=document.getElementById('case-reply-files');
    if (!item || !input) return;
    let box=document.getElementById('revision-associations');
    if (!box) { box=document.createElement('div'); box.id='revision-associations'; input.insertAdjacentElement('afterend',box); }
    const options=caseDocumentOptions(item);
    const requested=getRevisionInstructions(item).files.filter(label=>options.includes(label));
    let assignments=revisionAssociations.get(input);if(!assignments){assignments=new Map();revisionAssociations.set(input,assignments);}
    const chosen=[...input.files];
    for(const file of assignments.keys())if(!chosen.includes(file))assignments.delete(file);
    box.innerHTML=[...input.files].map((file,index)=>`<label class="revision-association"><strong data-revision-filename data-preserve-case>${escapeHtml(file.name)}</strong><select id="revision-label-${index}" required aria-label="${uxText('Jenis dokumen untuk','Document type for')} ${escapeHtml(file.name)}"><option value="">${systemText('Pilih dokumen yang diperbaiki')}</option>${options.map(label=>`<option value="${escapeHtml(label)}" ${((requested.length===1 && input.files.length===1 && requested[0]===label) || (options.length===1 && options[0]===label))?'selected':''}>${escapeHtml(systemText(label))}</option>`).join('')}</select></label>`).join('');
    bindLanguageBlock(box);
    box.querySelectorAll('select').forEach((select,index)=>{
        const file=chosen[index];
        if(options.includes(assignments.get(file)))select.value=assignments.get(file);
        assignments.set(file,select.value);
        select.addEventListener('change',()=>assignments.set(file,select.value));
    });
}

function revisionFileLabels(files,item) {
    const labels=files.map((file,index)=>document.getElementById('revision-label-'+index)?.value || '');
    const allowed=caseDocumentOptions(item);
    if (labels.some(label=>!allowed.includes(label)) || new Set(labels).size!==labels.length) throw new Error(systemText('Pilih jenis dokumen yang berbeda untuk setiap berkas perbaikan.'));
    const requested=getRevisionInstructions(item).files.filter(label=>allowed.includes(label));
    if (requested.some(label=>!labels.includes(label))) throw new Error(systemText('Unggah setiap dokumen yang diminta admin.'));
    return labels;
}
function renderServiceSettings() {
    const container=document.getElementById('service-settings');
    if (!container || currentUser.role!=='admin' || serviceSettingsEditing) return;
    const signature=JSON.stringify([currentLang,serviceSettings]);if(container.dataset.settingsSignature===signature&&container.children.length)return;
    container.dataset.settingsSignature=signature;
    container.innerHTML=SERVICE_TYPES.map((type,index)=>{ const s=serviceSetting(type); return `<fieldset class="service-setting"><legend>${escapeHtml(systemText(type))}</legend><label class="service-enabled"><input type="checkbox" id="service-enabled-${index}" ${s.enabled?'checked':''}> ${systemText('Aktif')}</label><div class="service-setting-fields"><label>${systemText('Dibuka (WIB)')}<input type="date" id="service-open-${index}" value="${escapeHtml(s.open)}"></label><label>${systemText('Ditutup (WIB)')}<input type="date" id="service-close-${index}" value="${escapeHtml(s.close)}"></label><label>${systemText('Target admin (hari)')}<input type="number" min="1" max="365" step="1" id="service-admin-${index}" value="${Number(s.adminDays)}"></label><label>${systemText('Target revisi (hari)')}<input type="number" min="1" max="365" step="1" id="service-student-${index}" value="${Number(s.studentDays)}"></label></div></fieldset>`; }).join('');
    bindLanguageBlock(container);
    container.querySelectorAll('input').forEach(input=>input.addEventListener('input',()=>{serviceSettingsEditing=true;}));
}
async function saveServiceSettings(event) {
    event.preventDefault();
    if (currentUser.role!=='admin'||!getSessionToken()||savingServiceSettings) return;
    if(isOffline){showToast(uxText('Tidak dapat menyimpan pengaturan saat offline.','Cannot save settings while offline.'),'error');return;}
    const read=()=>SERVICE_TYPES.map((type,index)=>({type,enabled:document.getElementById('service-enabled-'+index).checked,open:document.getElementById('service-open-'+index).value,close:document.getElementById('service-close-'+index).value,adminDays:Number(document.getElementById('service-admin-'+index).value),studentDays:Number(document.getElementById('service-student-'+index).value)}));
    const services=read();
    if (services.some(s=>s.open && s.close && s.open>s.close)) { showToast('Tanggal tutup harus sesudah atau sama dengan tanggal buka.','error'); return; }
    if(services.some(s=>![s.adminDays,s.studentDays].every(value=>Number.isInteger(value)&&value>=1&&value<=365))){showToast(uxText('Target layanan harus bilangan bulat antara 1 dan 365 hari.','Service targets must be whole numbers from 1 to 365 days.'),'error');return;}
    const button=document.getElementById('save-service-settings'); button.disabled=true;
    savingServiceSettings=true;const epoch=sessionEpoch;
    try { const response=await apiPost(GAS_URL,{method:'POST',body:JSON.stringify({action:'save_services',services}),headers:{'Content-Type':'text/plain;charset=utf-8'}}); const result=await readApiResult(response); if (epoch!==sessionEpoch) return; if(result.status!=='success') throw new Error(result.message); if(Array.isArray(result.services))serviceSettings=result.services;const unchanged=JSON.stringify(read())===JSON.stringify(services);serviceSettingsEditing=!unchanged;renderServiceSettings();filterAdminData();showToast(unchanged?uxText('Periode dan target layanan tersimpan.','Service dates and targets saved.'):uxText('Pengaturan terkirim. Perubahan isian berikutnya belum disimpan.','Settings saved. Your newer edits have not been saved yet.'),'success'); }
    catch(error) { if(epoch===sessionEpoch) showToast(error.message || 'Pengaturan belum tersimpan.','error'); }
    finally { if(epoch===sessionEpoch){savingServiceSettings=false;if(button.isConnected)button.disabled=false;} }
}
function renderBackupStatus(backup) {
    const el=document.getElementById('backup-status'); if(!el || currentUser.role!=='admin') return;
    latestBackup = backup;
    const labels={success:uxText('Cadangan lengkap','Backup complete'),partial:uxText('Cadangan sebagian — ada berkas yang belum tersalin','Partial backup — some files were not copied'),failed:uxText('Cadangan gagal — periksa log backend','Backup failed — check the backend log'),running:uxText('Cadangan sedang diproses','Backup in progress')};
    const warnings={
        missingTrigger:uxText('Pemicu lanjutan tidak ditemukan. Periksa continueBackup di Apps Script','Continuation trigger missing. Check continueBackup in Apps Script'),
        stalled:uxText('Cadangan macet. Tidak ada kemajuan selama 20 menit. Periksa log eksekusi','Backup stalled. No progress for 20 minutes. Check execution logs'),
        expired:uxText('Masa kerja habis. Periksa batch berikutnya','Worker lease expired. Check the next batch'),
        waiting:uxText('Menunggu batch berikutnya','Waiting for the next batch'),
        unknownAge:uxText('Waktu kemajuan terakhir tidak tersedia. Periksa log','Last progress time unknown. Check logs'),
        invalidJob:uxText('Data tugas cadangan tidak valid. Periksa log','Invalid backup job. Check logs'),
        missingJob:uxText('Tugas cadangan tidak ditemukan. Periksa log','Backup job missing. Check logs')
    };
    const schedule=backup.scheduleUnknown ? uxText('Jadwal tidak dapat diperiksa','Schedule unavailable') :
        (backup.scheduled ? uxText('Jadwal harian aktif (sekitar 04.00 WIB)','Daily schedule active (around 04:00 WIB, UTC+7)') : uxText('Jadwal belum aktif','Schedule is not active'));
    const warning=warnings[backup.warning];
    const status=warning && backup.state==='running' ? warning :
        [labels[backup.state] || uxText('Belum ada cadangan','No backup yet'),warning].filter(Boolean).join('. ');
    el.textContent=`${schedule}. ${status}${backup.time?' · '+new Date(backup.time).toLocaleString(currentLang === 'id' ? 'id-ID' : 'en-GB',{timeZone:'Asia/Jakarta'}):''}${Number.isInteger(backup.files)?' · '+backup.files+' '+uxText('berkas','files'):''}${backup.running && Number.isInteger(backup.copied)?' · '+backup.copied+' '+uxText('berkas sudah diproses','files processed'):''}.`;
    if (!backup.running && backup.continuationScheduled===false && backup.scheduled)
        el.textContent+=' '+warnings.missingTrigger+'.';
    const link=document.getElementById('backup-folder');
    link.hidden=!backup.folderId;
    if(backup.folderId) link.href='https://drive.google.com/drive/folders/'+encodeURIComponent(backup.folderId);
    else link.removeAttribute('href');
}
async function refreshBackupStatus() {
    if(currentUser.role!=='admin'||!getSessionToken()||backupStatusBusy) return;
    backupStatusBusy=true;
    const epoch=sessionEpoch;
    const button=document.querySelector('[onclick="refreshBackupStatus()"]');if(button)button.disabled=true;
    try { const response=await apiPost(GAS_URL,{method:'POST',body:JSON.stringify({action:'backup_status'}),headers:{'Content-Type':'text/plain;charset=utf-8'}}); const result=await readApiResult(response); if(epoch!==sessionEpoch) return; if(result.status!=='success') throw new Error(result.message); renderBackupStatus(result.backup); }
    catch(error) { if(epoch===sessionEpoch) showToast(error.message || 'Status cadangan belum tersedia.','error'); }
    finally{if(epoch===sessionEpoch){backupStatusBusy=false;if(button)button.disabled=false;}}
}
async function downloadReceipt(id,button) {
    if (!['admin','mhs'].includes(currentUser.role)) return;
    const epoch=sessionEpoch;
    if(button) button.disabled=true;
    try {
        const response=await apiPost(GAS_URL,{method:'POST',body:JSON.stringify({action:'get_receipt',id:String(id)}),headers:{'Content-Type':'text/plain;charset=utf-8'}});
        const result=await readApiResult(response); if(epoch!==sessionEpoch) return;
        if(result.status!=='success') throw new Error(result.message);
        if(typeof result.base64!=='string' || result.base64.length>7000000) throw new Error('Bukti belum dapat diunduh.');
        const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
        if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-') throw new Error('Bukti PDF belum valid. Coba lagi.');
        const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
        const link=document.createElement('a'); link.href=url; link.download=safeDownloadName(result.fileName,'IPCOS.pdf'); document.body.appendChild(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),10000);
    } catch(error) { if(epoch===sessionEpoch) showToast(error.message || 'Bukti belum dapat diunduh.','error'); }
    finally { if(epoch===sessionEpoch && button?.isConnected) button.disabled=false; }
}
document.addEventListener('click',event=>{const button=event.target.closest('[data-receipt-id]'); if(button) downloadReceipt(button.dataset.receiptId,button);});
document.addEventListener('change',event=>{if(event.target.id==='case-reply-files') renderRevisionAssociations();});

const caseBlobUrls = new Set();
let documentRequestVersion = 0;
let caseDocumentEpoch = 0;
let pendingCasePreview = null;
function markCasePreviewBusy(request,button) {
    if (!button || request.buttons.has(button)) return;
    request.buttons.set(button,{disabled:button.disabled,busy:button.getAttribute('aria-busy')});
    button.ipcosPendingPreview=request; button.disabled=true; button.setAttribute('aria-busy','true');
}
function releaseCasePreview(request) {
    if (!request) return;
    for (const [button,previous] of request.buttons) {
        if (button.ipcosPendingPreview!==request) continue;
        delete button.ipcosPendingPreview; button.disabled=previous.disabled;
        if (previous.busy===null) button.removeAttribute('aria-busy'); else button.setAttribute('aria-busy',previous.busy);
    }
    request.buttons.clear(); request.complete();
    if (pendingCasePreview===request) pendingCasePreview=null;
}
function isPrivateDriveUrl(url) { try { return ['drive.google.com','docs.google.com'].includes(new URL(url).hostname); } catch (_) { return false; } }
function caseDocumentReadingContext(item,url) {
    let logs=[];try{logs=JSON.parse(item.note||'[]');}catch(_){}
    const metadata=Array.isArray(logs)?logs.flatMap(log=>Array.isArray(log?.documents)?log.documents:[]):[];
    const document=metadata.slice().reverse().find(file=>file?.url===url);
    const version=Number(document?.version);
    return {requestId:String(item.id),documentUrl:url,version:Number.isInteger(version)&&version>0&&typeof document?.label==='string'&&document.label.trim()?version:0};
}
function prepareCasePreview(panel,index,file,pageRef=null) {
    panel.querySelector('.case-preview-context')?.remove();
    const context=document.createElement('div');context.className='case-preview-context';
    const title=document.createElement('h4');title.dataset.preserveCase='';title.textContent=documentText(file.label);
    const actions=document.createElement('div');actions.className='button-row';
    const source=document.createElement('a');source.className='btn-secondary';source.href=file.url;source.target='_blank';source.rel='noopener noreferrer';source.dataset.documentId='Buka Berkas Asli';source.dataset.documentEn='Open Original File';source.textContent=uxText(source.dataset.documentId,source.dataset.documentEn);
    const retry=document.createElement('button');retry.type='button';retry.className='btn-secondary';retry.dataset.casePreviewRetry=String(index);retry.dataset.documentId='Coba Lagi';retry.dataset.documentEn='Try Again';retry.textContent=uxText(retry.dataset.documentId,retry.dataset.documentEn);retry.hidden=true;
    retry.addEventListener('click',()=>previewCaseFile(index,null,pageRef));
    actions.append(source,retry);context.append(title,actions);panel.prepend(context);
    panel.querySelector('p').setAttribute('role','status');
}
function clearCaseBlobUrls(preserveView=false) {
    window.IPCOSStudentCorrections?.reset();
    releaseCasePreview(pendingCasePreview);
    documentRequestVersion++; caseDocumentEpoch++;
    caseBlobUrls.forEach(url=>URL.revokeObjectURL(url)); caseBlobUrls.clear();
    window.IPCOSDocuments?.reset(document.getElementById('case-file-preview'));
    document.querySelector('#case-file-preview .case-preview-context')?.remove();
    document.getElementById('case-file-preview')?.setAttribute('aria-busy','false');
    window.IPCOSDocuments?.clearLocal();
    const modal=document.getElementById('modal-case-detail');if(modal){const view=preserveView&&['admin','mhs'].includes(currentUser.role)?(modal.dataset.workspaceView||'documents'):null;modal.classList.remove('has-document-preview','has-document-comparison');delete modal.dataset.workspaceView;if(view){modal.dataset.workspaceView=view;if(currentUser.role==='mhs')modal.classList.add('has-document-preview');}}
}
async function accessCaseDocument(index,preview=false,button=null,pageRef=null) {
    const item=currentCase(), file=item && getCaseFiles(item)[index];
    if(!file || !isPrivateDriveUrl(file.url)) return;
    const targetPage=window.IPCOSPageNotes?.normalize(pageRef)||null,referenceSignature=JSON.stringify(targetPage);
    if(preview) {
        button ||= [...document.querySelectorAll('#case-detail-content [data-preview-index]')].find(control=>Number(control.dataset.previewIndex)===index);
        if(pendingCasePreview?.epoch===sessionEpoch && pendingCasePreview.id===String(item.id) && pendingCasePreview.url===file.url && pendingCasePreview.context===caseDocumentEpoch && pendingCasePreview.referenceSignature===referenceSignature) {
            markCasePreviewBusy(pendingCasePreview,button);
            return pendingCasePreview.promise;
        }
    }
    if(preview)clearCaseBlobUrls(true);
    const epoch=sessionEpoch, id=String(item.id), version=preview?++documentRequestVersion:0, contextVersion=caseDocumentEpoch;
    let previewRequest=null;
    if(preview) {
        let complete; const promise=new Promise(resolve=>complete=resolve);
        previewRequest={epoch,id,url:file.url,context:contextVersion,referenceSignature,buttons:new Map(),promise,complete};
        pendingCasePreview=previewRequest;markCasePreviewBusy(previewRequest,button);
    }
    const panel=document.getElementById('case-file-preview');
    if(preview) { window.IPCOSDocuments.reset(panel);prepareCasePreview(panel,index,file,targetPage);panel.hidden=false;panel.setAttribute('aria-busy','true');const helper=panel.querySelector('p');helper.dataset.documentId='Memuat berkas melalui sesi IPCOS…';helper.dataset.documentEn='Loading the file through your IPCOS session…';helper.textContent=uxText(helper.dataset.documentId,helper.dataset.documentEn); panel.querySelector('iframe').src='about:blank'; window.IPCOSReviewTools?.previewReady(); }
    if(button && !preview) button.disabled=true;
    try {
        const response=await apiPost(GAS_URL,{method:'POST',body:JSON.stringify({action:'get_document',id,url:file.url}),headers:{'Content-Type':'text/plain;charset=utf-8'}});
        const result=await readApiResult(response);
        if(epoch!==sessionEpoch || selectedCaseId!==id || contextVersion!==caseDocumentEpoch || (preview && version!==documentRequestVersion) || document.getElementById('modal-case-detail').style.display==='none') return;
        if(result.status!=='success') throw new Error(result.message || 'Berkas belum dapat dibaca.');
        if(typeof result.base64!=='string' || result.base64.length>13981016) throw new Error('Ukuran berkas tidak valid.');
        const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
        if(!bytes.length)throw new Error(uxText('Berkas kosong.','The file is empty.'));
        const mime=window.IPCOSDocuments.trustedMime(bytes,String(result.mimeType || 'application/octet-stream'),result.fileName);
        const url=URL.createObjectURL(new Blob([bytes],{type:mime})); caseBlobUrls.add(url);
        const name=String(result.fileName || 'dokumen').replace(/[\\/\x00-\x1f]/g,'_');
        if(preview) {
            window.IPCOSDocuments.render(panel,url,mime,name,{...caseDocumentReadingContext(item,file.url),pageRef:targetPage});
            window.IPCOSReviewTools?.previewReady();
        } else {
            const link=document.createElement('a');link.href=url;link.download=safeDownloadName(name);document.body.appendChild(link);link.click();link.remove();
        }
    } catch(error) { if(epoch===sessionEpoch && contextVersion===caseDocumentEpoch && (!preview || version===documentRequestVersion)) { showToast(error.message || 'Berkas belum dapat dibaca.','error'); if(preview && panel.isConnected) {const helper=panel.querySelector('p');helper.dataset.documentId='Berkas belum dapat dimuat di IPCOS. Coba Lagi atau pilih Buka Berkas Asli. Untuk Google Drive, gunakan akun yang memiliki akses.';helper.dataset.documentEn='The file could not be loaded in IPCOS. Try Again or choose Open Original File. For Google Drive, use an account with access.';helper.textContent=uxText(helper.dataset.documentId,helper.dataset.documentEn);panel.querySelector('[data-case-preview-retry]').hidden=false;} } }
    finally { if(preview){if(epoch===sessionEpoch&&contextVersion===caseDocumentEpoch&&version===documentRequestVersion)panel.setAttribute('aria-busy','false');releaseCasePreview(previewRequest);} else if(epoch===sessionEpoch && button?.isConnected) button.disabled=false; }
}
document.addEventListener('click',event=>{const button=event.target.closest('[data-document-index]');if(button)accessCaseDocument(Number(button.dataset.documentIndex),false,button);});

// Compare only versions already attached to this accessible request.
function comparableCaseFiles(item,label) {
    let logs=[];try{logs=JSON.parse(item.note||'[]');}catch(_){}
    const metadata=Array.isArray(logs)?logs.flatMap(log=>Array.isArray(log.documents)?log.documents:[]):[],seen=new Set();
    return getCaseFiles(item).flatMap((file,index)=>{
        const doc=metadata.slice().reverse().find(doc=>doc.url===file.url);
        if(!doc||doc.label!==label||!Number.isInteger(Number(doc.version))||Number(doc.version)<1||!isPrivateDriveUrl(file.url)||seen.has(file.url))return [];
        seen.add(file.url);return [{...file,index,version:Number(doc.version),fileName:String(doc.fileName||file.label)}];
    }).sort((a,b)=>a.version-b.version);
}
async function compareCaseDocuments(label,oldIndex=null,newIndex=null) {
    const item=currentCase();if(!item||!['admin','mhs'].includes(currentUser.role))return;
    const versions=comparableCaseFiles(item,label);if(versions.length<2)return;
    const before=versions.find(file=>file.index===oldIndex)||versions.at(-2),after=versions.find(file=>file.index===newIndex)||versions.at(-1);
    if(before.url===after.url){showToast(uxText('Pilih dua versi berkas yang berbeda.','Choose two different file versions.'),'error');return;}
    if(currentUser.role==='admin'&&window.IPCOSReviewTools?.selectFile(after.index)===false)return;
    clearCaseBlobUrls(true);const epoch=sessionEpoch,id=String(item.id),context=caseDocumentEpoch,request=++documentRequestVersion;
    const panel=document.getElementById('case-file-preview');panel.hidden=false;panel.querySelector('p').textContent=uxText('Bandingkan isi dua versi. Tampilan ini tidak menilai atau menyetujui perubahan secara otomatis.','Compare the two versions. This view does not evaluate or approve changes automatically.');
    const shell=document.createElement('div');shell.className='document-comparison';
    for(const [side,file] of [['before',before],['after',after]]){
        const column=document.createElement('section');column.className='comparison-column';
        const heading=document.createElement('h4');heading.dataset.documentId=side==='before'?'Versi Pembanding':'Versi yang Ditinjau';heading.dataset.documentEn=side==='before'?'Comparison Version':'Version Being Reviewed';heading.textContent=uxText(heading.dataset.documentId,heading.dataset.documentEn);
        const select=document.createElement('select');select.dataset.compareSide=side;select.dataset.preserveCase='true';select.setAttribute('aria-label',heading.textContent);
        for(const version of versions){const option=document.createElement('option');option.value=String(version.index);option.dataset.documentId='Versi '+version.version+' · '+version.fileName;option.dataset.documentEn='Version '+version.version+' · '+version.fileName;option.textContent=uxText(option.dataset.documentId,option.dataset.documentEn);option.selected=version.index===file.index;select.append(option);}
        const viewer=document.createElement('div');viewer.className='comparison-panel';viewer.innerHTML='<p class="field-helper"></p>';
        viewer.querySelector('p').textContent=uxText('Memuat berkas melalui sesi IPCOS…','Loading the file through your IPCOS session…');column.append(heading,select,viewer);shell.append(column);
        select.addEventListener('change',()=>compareCaseDocuments(label,Number(shell.querySelector('[data-compare-side=before]').value),Number(shell.querySelector('[data-compare-side=after]').value)));
    }
    const close=document.createElement('button');close.type='button';close.className='btn-secondary comparison-tools';close.dataset.documentId='Tutup Perbandingan';close.dataset.documentEn='Close Comparison';close.textContent=uxText(close.dataset.documentId,close.dataset.documentEn);close.addEventListener('click',()=>{clearCaseBlobUrls(true);panel.hidden=true;document.querySelector('[data-compare-label]')?.focus();});
    panel.prepend(close,shell);document.getElementById('modal-case-detail').classList.add('has-document-comparison');window.IPCOSReviewTools?.previewReady();
    const active=()=>epoch===sessionEpoch&&selectedCaseId===id&&context===caseDocumentEpoch&&request===documentRequestVersion&&shell.isConnected&&document.getElementById('modal-case-detail').style.display!=='none';
    // Sequential fetches avoid doubling Apps Script requests and peak decoding memory.
    for(const [index,file] of [before,after].entries()){
        const target=shell.children[index].querySelector('.comparison-panel');
        try{
            const response=await apiPost(GAS_URL,{method:'POST',body:JSON.stringify({action:'get_document',id,url:file.url}),headers:{'Content-Type':'text/plain;charset=utf-8'}}),result=await readApiResult(response);
            if(!active())return;if(result.status!=='success')throw new Error(result.message||uxText('Berkas belum dapat dibaca.','The file could not be read.'));
            if(typeof result.base64!=='string'||result.base64.length>13981016)throw new Error(uxText('Ukuran berkas tidak valid.','Invalid file size.'));
            const bytes=Uint8Array.from(atob(result.base64),char=>char.charCodeAt(0));if(!bytes.length)throw new Error(uxText('Berkas kosong.','The file is empty.'));
            const mime=window.IPCOSDocuments.trustedMime(bytes,String(result.mimeType||'application/octet-stream'),result.fileName),url=URL.createObjectURL(new Blob([bytes],{type:mime}));caseBlobUrls.add(url);
            window.IPCOSDocuments.render(target,url,mime,String(result.fileName||file.fileName).replace(/[\\/\x00-\x1f]/g,'_'),caseDocumentReadingContext(item,file.url));
        }catch(error){if(active())target.querySelector('p').textContent=systemText(error.message||uxText('Berkas gagal dimuat. Pilih ulang versi untuk mencoba lagi.','The file failed to load. Select the version again to retry.'));}
    }
}
document.addEventListener('click',event=>{const button=event.target.closest('[data-compare-label]');if(button)compareCaseDocuments(button.dataset.compareLabel);});
