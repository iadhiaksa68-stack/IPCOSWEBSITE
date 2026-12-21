const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let now=1700000000000;
const props={},node={},link={removeAttribute(){delete this.href}};
const ctx={Date:class extends Date{static now(){return now}},currentUser:{role:'admin'},currentLang:'en',
 uxText:(id,en)=>ctx.currentLang==='id'?id:en,document:{getElementById:id=>id==='backup-status'?node:link}};
const p={getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v};
ctx.PropertiesService={getScriptProperties:()=>p};
let names=['scheduledBackup','continueBackup'];
ctx.ScriptApp={getProjectTriggers:()=>names.map(n=>({getHandlerFunction:()=>n}))};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('backend/Features.gs','utf8'),ctx);
const ui=fs.readFileSync('features.js','utf8');
vm.runInContext(ui.slice(ui.indexOf('function renderBackupStatus('),ui.indexOf('async function refreshBackupStatus(')),ctx);
function check(label,warning,en,id){
 const before=JSON.stringify(props),s=ctx.featureBackupStatus();
 assert.equal(JSON.stringify(props),before);
 assert.equal(s.warning,warning,label);
 for(const [lang,phrase] of [['en',en],['id',id]]){
   ctx.currentLang=lang;ctx.renderBackupStatus(s);assert(node.textContent.includes(phrase),node.textContent);
   if(warning)assert.doesNotMatch(node.textContent,/Backup in progress|Cadangan sedang diproses/);
 }
 console.log('PASS',label);
}
const job=value=>props.IPCOS_BACKUP_JOB=JSON.stringify(value);
const state=value=>props.IPCOS_BACKUP_STATUS=JSON.stringify({state:value});
state('running');
const worker={cursor:100};
ctx.claimBackupBatch_(p,worker);
check('active',undefined,'in progress','diproses');
now+=540000;
check('expired at boundary','expired','lease expired','Masa kerja habis');
names.pop();
check('no continuation','missingTrigger','trigger missing','tidak ditemukan');
names.push('continueBackup');
job({cursor:100,progressAt:worker.progressAt});
now+=659999;
check('normal handoff','waiting','next batch','berikutnya');
now++;
check('20 minutes without progress','stalled','Backup stalled','Cadangan macet');
ctx.claimBackupBatch_(p,worker);
check('reclaim without progress','stalled','Backup stalled','Cadangan macet');
job({cursor:200,progressAt:now});
check('new progress resets warning','waiting','next batch','berikutnya');
job({cursor:100});
check('legacy cursor','unknownAge','unknown','tidak tersedia');
props.IPCOS_BACKUP_JOB='{';
check('invalid job','invalidJob','Invalid','tidak valid');
delete props.IPCOS_BACKUP_JOB;
check('missing job','missingJob','job missing','tidak ditemukan');
state('partial');check('partial',undefined,'Partial backup','sebagian');
state('failed');check('failed',undefined,'Backup failed','gagal');
state('success');check('completed',undefined,'Backup complete','lengkap');
names.pop();check('idle missing trigger',undefined,'trigger missing','tidak ditemukan');
names=[];check('no daily trigger',undefined,'not active','belum aktif');
names=null;check('trigger query error',undefined,'unavailable','tidak dapat');
ctx.currentUser.role='mhs';node.textContent='';ctx.renderBackupStatus({warning:'stalled'});assert.equal(node.textContent,'');
console.log('PASS no student warning');
