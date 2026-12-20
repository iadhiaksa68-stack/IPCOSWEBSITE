const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const source=fs.readFileSync(__dirname+'/backend-transactions.fixture.cjs','utf8')+'\n'+fs.readFileSync(__dirname+'/backend-create.fixture.cjs','utf8')+'\n'+fs.readFileSync(__dirname+'/../backend/Features.gs','utf8')+'\n'+fs.readFileSync(__dirname+'/../backend/Next.gs','utf8');
let properties={};let session={role:'admin',nama:'Admin'};
let regs,dosens,students,created,failUpload,failWrite,locked,lockAllowed,dispatches;const checks=[];
const headers=['id','date','nim','nama','jenis','detail','link','status','note'];
const makeRecord=(id,status,jenis='Proposal',detail='Judul')=>[id,'2026-10-05','A','Mahasiswa A',jenis,detail,'',status,'[]'];
function sheet(name){return {getDataRange:()=>({getValues:()=>structuredClone(name==='Registrasi'?regs:dosens)}),appendRow:row=>{if(failWrite)throw Error('Sheet error');regs.push(row)},getRange:(r,c)=>({setValue:v=>{dosens[r-1][c-1]=v},setValues:values=>{if(name==='Registrasi'){if(failWrite)throw Error('Sheet error');regs[r-1]=structuredClone(values[0]);}else values[0].forEach((v,i)=>dosens[r-1][c-1+i]=v)}})};}
const ctx={SHEET_ID:'test',SHEET_REGISTRASI:'Registrasi',SHEET_MAHASISWA:'Mahasiswa',SHEET_DOSEN:'DataDosen',DRIVE_FOLDER_ID:'test',
 SpreadsheetApp:{openById:()=>({getSheetByName:sheet})},getOrCreateSheet:()=>sheet('Registrasi'),getSheetData:s=>s.getDataRange?s.getDataRange().getValues().slice(1).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]]))):students,
 PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...properties}),getProperty:key=>properties[key],setProperty:(key,value)=>{properties[key]=value},deleteProperty:key=>delete properties[key]})},
 ScriptApp:{getProjectTriggers:()=>[]}, getSession:()=>session,
 Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(algorithm,value)=>[...crypto.createHash('sha256').update(String(value)).digest()],formatDate:()=> '2026-10-05',base64Encode:bytes=>Buffer.from(bytes).toString('base64'),base64Decode:b=>Array.from(Buffer.from(b,'base64')),newBlob:(bytes,mime,name)=>({bytes,mime,name,getAs:()=>({getBytes:()=>Buffer.from('%PDF-1.4 TEST')})})},
 DriveApp:{getFolderById:()=>({getFoldersByName:()=>({hasNext:()=>true,next:()=>({createFile:blob=>{if(failUpload===created.length+1)throw Error('Drive error');const file={blob,trashed:false,getUrl:()=> 'https://drive.google.com/file/d/test'+created.length+'/view',setTrashed:v=>file.trashed=v};created.push(file);return file;}})})})},
 LockService:{getScriptLock:()=>({tryLock:()=>{if(lockAllowed)locked=true;return lockAllowed},hasLock:()=>locked,releaseLock:()=>locked=false})},
 ContentService:{MimeType:{JSON:'json'},createTextOutput:content=>({content,setMimeType(){return this}})},
 dispatchPost:()=>{assert(locked);dispatches++;return {ok:true}}
};vm.createContext(ctx);vm.runInContext(source,ctx);ctx.auditStudent=nim=>students.find(s=>s.NIM===nim && s.Status==='Aktif');
function reset(){regs=[headers,makeRecord('r','Revision')];dosens=[['Nama','Terpakai','Maksimal'],['Baru',1,2],['Lama',2,5]];students=[{NIM:'A',Nama:'A',Status:'Aktif'}];created=[];failUpload=0;failWrite=false;locked=false;lockAllowed=true;dispatches=0;properties={};for(const nim of ['A','B'])properties[ctx.academicKey(nim)]=JSON.stringify({level:1,revision:1,events:[]});session={role:'admin',nama:'Admin'};}
const file={label:'Form ACC Seminar Proposal',fileName:'uji.pdf',mimeType:'application/pdf',base64:Buffer.from('%PDF-1.4\nTEST\n%%EOF').toString('base64')};
const revision={id:'r',senderRole:'mhs',senderName:'A',status:'Resubmitted',noteText:'Sudah diperbaiki',files:[file]};
const accept={id:'r',senderRole:'admin',senderName:'Admin',status:'Accepted',noteText:'Diterima',files:[],dospem:'Baru'};
function test(name,fn){reset();fn();checks.push(name);console.log('PASS '+name)}
test('Failed upload preserves revision status and note',()=>{failUpload=1;assert.throws(()=>ctx.handleUpdate(revision),/Drive error/);assert.equal(regs[1][7],'Revision');assert.equal(regs[1][8],'[]');});
test('Partial upload failure discards only newly created test files',()=>{regs[1][4]='Outline';failUpload=2;assert.throws(()=>ctx.handleUpdate({...revision,files:[{...file,label:'Transkrip'},{...file,label:'Draft Proposal'}]}));assert(created[0].trashed);assert.equal(regs[1][6],'');});
test('Revision successful; repeated processing rejected',()=>{assert.equal(ctx.handleUpdate(revision).status,'success');assert.equal(regs[1][7],'Resubmitted');assert.throws(()=>ctx.handleUpdate(revision));assert.equal(created.length,1)});
test('Full supervisor cannot be assigned and status unchanged',()=>{regs[1]=makeRecord('r','Pending','Outline');dosens[1][1]=2;assert.throws(()=>ctx.handleUpdate(accept),/penuh/);assert.equal(regs[1][7],'Pending');assert.equal(dosens[1][1],2)});
test('Approval increments once and rejects stale second admin',()=>{regs[1]=makeRecord('r','Pending','Outline');ctx.handleUpdate(accept);assert.equal(dosens[1][1],2);assert.throws(()=>ctx.handleUpdate(accept));assert.equal(dosens[1][1],2)});
test('Failed sheet commit rolls quota back',()=>{regs[1]=makeRecord('r','Pending','Outline');failWrite=true;assert.throws(()=>ctx.handleUpdate(accept),/Sheet error/);assert.equal(dosens[1][1],1);assert.equal(regs[1][7],'Pending')});
test('Verified supervisor transfer decrements old and increments new',()=>{regs=[headers,makeRecord('old','Accepted','Outline','<b>Dosen Pembimbing:</b> Lama'),makeRecord('r','Pending','Pergantian Pembimbing')];ctx.handleUpdate(accept);assert.equal(dosens[1][1],2);assert.equal(dosens[2][1],1)});
test('Invalid quota rejected',()=>{for(const [used,max] of [[-1,5],[1,0],[6,5],[1.2,5],['',5]])assert.throws(()=>ctx.auditQuota(used,max));assert.equal(ctx.auditQuota(0,5).max,5)});
test('Invalid file count, base64, extension and empty data rejected',()=>{for(const files of [[],[...Array(6)].map(()=>file),[{...file,fileName:'a.exe'}],[{...file,base64:'!!!!'}],[{...file,base64:''}]])assert.throws(()=>ctx.auditFiles(files,5,1,false))});
test('Archives remain supported for defense and blocked for other types',()=>{const zip={...file,fileName:'ujian.zip',base64:require('./fixtures.cjs').zip(['dokumen.pdf']).toString('base64')};assert.equal(ctx.auditFiles([zip],5,1,true).length,1);assert.throws(()=>ctx.auditFiles([zip],5,1,false))});
test('Removed/inactive students lose access',()=>{assert(ctx.auditStudent('A'));students=[];assert.equal(ctx.auditStudent('A'),undefined);students=[{NIM:'A',Status:'Nonaktif'}];assert.equal(ctx.auditStudent('A'),undefined)});
test('Write dispatch holds lock and releases; busy server avoids dispatch',()=>{ctx.doPost({postData:{contents:'{"action":"update"}'}});assert.equal(dispatches,1);assert.equal(locked,false);lockAllowed=false;const response=ctx.doPost({postData:{contents:'{"action":"create"}'}});assert.equal(JSON.parse(response.content).status,'error');assert.equal(dispatches,1)});

test('SOP routes reach authenticated feature dispatch without an outer save lock',()=>{const original=ctx.featureDispatch;const actions=[];ctx.featureDispatch=data=>{assert.equal(locked,false);actions.push(data.action);return {status:'success'};};try{for(const action of ['get_sop','save_sop','get_sop_file'])assert.equal(JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({action,type:'sop_magang'})}}).content).status,'success');assert.deepEqual(actions,['get_sop','save_sop','get_sop_file']);assert.equal(dispatches,0);}finally{ctx.featureDispatch=original;}});
test('Legacy content writes cannot bypass SOP revision and attachment validation',()=>{for(const type of ['sop_magang','sop_tugas_akhir']){const result=JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({action:'update_content',type,content:'{}'})}}).content);assert.equal(result.status,'error');assert.match(result.message,/editor SOP/);}assert.equal(dispatches,0);assert.equal(locked,false);});
test('Duplicate active requests are rejected before upload; completed types may start again',()=>{regs[1][7]='Pending';assert.equal(ctx.handleRegistration({nim:'A',jenis:'Proposal'}).status,'duplicate');assert.equal(created.length,0);regs[1][7]='Accepted';assert.equal(ctx.featureCheckCreate({nim:'A',jenis:'Proposal'}),null);assert.equal(ctx.featureCheckCreate({nim:'B',jenis:'Proposal'}),null)});
test('Server closes new registrations at date boundary but revisions remain possible',()=>{properties.IPCOS_SERVICE_CONFIG=JSON.stringify({Proposal:{enabled:false}});assert.throws(()=>ctx.featureCheckCreate({nim:'B',jenis:'Proposal'}),/ditutup/);ctx.handleUpdate(revision);assert.equal(regs[1][7],'Resubmitted');properties.IPCOS_SERVICE_CONFIG=JSON.stringify({Proposal:{enabled:true,open:'2026-10-06'}});assert.throws(()=>ctx.featureCheckCreate({nim:'B',jenis:'Proposal'}));properties.IPCOS_SERVICE_CONFIG=JSON.stringify({Proposal:{enabled:true,close:'2026-10-05'}});assert.equal(ctx.featureCheckCreate({nim:'B',jenis:'Proposal'}),null);});
test('Invalid configuration leaves existing settings unchanged',()=>{const services=ctx.featureConfig();services[0].close='2026-02-30';assert.throws(()=>ctx.featureSaveConfig({services}));assert.equal(properties.IPCOS_SERVICE_CONFIG,undefined);services[0].close='';services[0].adminDays=0;assert.throws(()=>ctx.featureSaveConfig({services}));});
test('Student cannot alter schedule or read backup metadata; expired token denied',()=>{session={role:'mhs',nim:'A'};for(const action of ['save_services','backup_status'])assert.throws(()=>ctx.featureDispatch({action}),/admin/);session=null;assert.throws(()=>ctx.featureDispatch({action:'get_receipt',id:'r'}),/Sesi/)});
test('PDF receipt is available only to record owner or administrator',()=>{assert.equal(ctx.featureReceipt({role:'mhs',nim:'A'},'r').status,'success');assert.throws(()=>ctx.featureReceipt({role:'mhs',nim:'B'},'r'),/akses/);assert.equal(ctx.featureReceipt({role:'admin'},'r').status,'success');assert.throws(()=>ctx.featureReceipt({role:'admin'},'missing'));});
test('Document association rejects unknown, repeated or missing requested labels',()=>{regs[1][4]='Outline';regs[1][8]=JSON.stringify([{role:'admin',message:'Berkas yang perlu diperbaiki:\n- Transkrip\n- Draft Proposal\n\nInstruksi:\nPerbaiki.'}]);for(const files of [[{...file,label:'Unknown'}],[{...file,label:'Transkrip'},{...file,label:'Transkrip'}],[{...file,label:'Transkrip'}]])assert.throws(()=>ctx.handleUpdate({...revision,files}));assert.equal(regs[1][7],'Revision');});
test('Initial versions and successive corrections are recorded without losing prior history',()=>{regs=[headers];ctx.handleRegistration({id:'r',date:'2026-10-05',nim:'A',nama:'A',jenis:'Proposal',detail:'Judul',files:[file]});let logs=JSON.parse(regs[1][8]);assert.equal(logs[0].documents[0].version,1);regs[1][7]='Revision';ctx.handleUpdate(revision);logs=JSON.parse(regs[1][8]);assert.equal(logs.at(-1).documents[0].version,2);regs[1][7]='Revision';ctx.handleUpdate(revision);logs=JSON.parse(regs[1][8]);assert.equal(logs.at(-1).documents[0].version,3);assert.equal(logs[0].documents[0].version,1);assert.equal(regs[1].length,9);});
test('Defense registration stores one labelled file per document; only the proposal minutes may be skipped',()=>{
 properties[ctx.academicKey('A')]=JSON.stringify({level:2,revision:1,updatedAt:'',events:[]});
 regs=[headers];const labels=ctx.featureLabels('Pendadaran');assert.equal(labels.length,12);
 const jpg={...file,fileName:'ktm.jpg',mimeType:'image/jpeg',base64:Buffer.from([255,216,255,224,0,16,74,70,73,70,0,1,255,217]).toString('base64')};
 const docs=skip=>labels.filter(label=>label!==skip).map(label=>label==='KTM'?{...jpg,label}:{...file,label});
 const base={id:'d1',date:'2026-10-05',nim:'A',nama:'A',jenis:'Pendadaran',detail:'Judul'};
 assert.equal(ctx.handleRegistration({...base,files:docs('Berita Acara Proposal dan Lembar Revisi')}).status,'success');
 let logs=JSON.parse(regs[1][8]);assert.equal(JSON.stringify(logs[0].documents.map(doc=>doc.label)),JSON.stringify(labels.filter(label=>label!=='Berita Acara Proposal dan Lembar Revisi')));assert.equal(created.length,11);assert.equal(regs[1][6].split('<br>').length,11);
 regs=[headers];created=[];assert.equal(ctx.handleRegistration({...base,id:'d2',files:docs()}).status,'success');assert.equal(created.length,12);
 for(const [files,message] of [[docs('KTM'),/Lengkapi berkas pendadaran: KTM/],[docs().reverse(),/Susunan berkas/],[[...docs(),{...file,label:'Berkas Lain'}],/Susunan berkas/],[docs().map((doc,i)=>i===0?{...doc,label:'Berkas Pendadaran'}:doc),/Susunan berkas/],[docs().map((doc,i)=>i===0?{...doc,fileName:'semua.zip'}:doc),/PDF, JPG, atau PNG/],[[{...file,label:'Berkas Pendadaran',fileName:'semua.pdf'}],/Susunan berkas|Lengkapi/]]){regs=[headers];created=[];assert.throws(()=>ctx.handleRegistration({...base,id:'bad',files}),message);assert.equal(created.length,0);assert.equal(regs.length,1);}
});
test('Defense corrections accept the new document labels and keep working for requests sent as one archive',()=>{
 regs[1][4]='Pendadaran';regs[1][8]=JSON.stringify([{role:'admin',message:'Berkas yang perlu diperbaiki:\n- KTM\n\nInstruksi:\nScan ulang.'}]);
 assert.equal(ctx.handleUpdate({...revision,files:[{...file,label:'KTM'}]}).status,'success');
 reset();regs[1][4]='Pendadaran';regs[1][8]=JSON.stringify([{role:'mhs',documents:[{label:'Berkas Pendadaran',fileName:'lama.zip',url:'x',version:1}]},{role:'admin',message:'Berkas yang perlu diperbaiki:\n- Berkas Pendadaran\n\nInstruksi:\nLengkapi.'}]);
 assert.equal(ctx.handleUpdate({...revision,files:[{...file,label:'Berkas Pendadaran'}]}).status,'success');
 const logs=JSON.parse(regs[1][8]);assert.equal(logs.at(-1).documents[0].label,'Berkas Pendadaran');assert.equal(logs.at(-1).documents[0].version,2);
 reset();regs[1][4]='Proposal';assert.throws(()=>ctx.handleUpdate({...revision,files:[{...file,label:'Berkas Pendadaran'}]}),/berbeda/);
});
test('Private document access requires ownership and exact record membership',()=>{regs[1][6]='<a href="https://drive.google.com/file/d/owned/view">Doc</a>';assert.throws(()=>ctx.featureDocument({role:'mhs',nim:'B'},{id:'r',url:'https://drive.google.com/file/d/owned/view'}),/akses/);assert.throws(()=>ctx.featureDocument({role:'mhs',nim:'A'},{id:'r',url:'https://drive.google.com/file/d/other/view'}),/termasuk/);const get=ctx.DriveApp.getFileById;ctx.DriveApp.getFileById=()=>({getSize:()=>100,getMimeType:()=> 'application/pdf',getName:()=> 'owned.pdf',getBlob:()=>({getBytes:()=>Buffer.from('%PDF-1.4')})});assert.equal(ctx.featureDocument({role:'mhs',nim:'A'},{id:'r',url:'https://drive.google.com/file/d/owned/view'}).status,'success');assert.equal(ctx.featureDocument({role:'admin'},{id:'r',url:'https://drive.google.com/file/d/owned/view'}).status,'success');ctx.DriveApp.getFileById=()=>({getSize:()=>11*1024*1024});assert.throws(()=>ctx.featureDocument({role:'mhs',nim:'A'},{id:'r',url:'https://drive.google.com/file/d/owned/view'}),/besar/);ctx.DriveApp.getFileById=get;session=null;assert.throws(()=>ctx.featureDispatch({action:'get_document'}),/Sesi/)});
for (const operation of ['create','update']) {
  for (const lostRead of [false,true]) {
    test(operation+' preserves committed attachments after lost acknowledgement, interrupted read='+lostRead,()=>{
      const original=ctx.getOrCreateSheet;
      const target=sheet('Registrasi');
      let written=false;
      const interrupt=()=>{written=true;throw Error('Acknowledgement lost');};
      const wrapped={
        getDataRange:()=>{if(written && lostRead)throw Error('Confirmation interrupted');return target.getDataRange();},
        appendRow:row=>{target.appendRow(row);interrupt();},
        getRange:(...args)=>({setValues:values=>{target.getRange(...args).setValues(values);interrupt();}})
      };
      ctx.getOrCreateSheet=()=>wrapped;
      try {
        if(operation==='create')regs=[headers];
        const submit=()=>operation==='create'
          ?ctx.handleRegistration({id:'r',date:'2026-10-05',nim:'A',nama:'A',jenis:'Proposal',detail:'Judul',files:[file]})
          :ctx.handleUpdate(revision);
        if(lostRead)assert.throws(submit,/Confirmation interrupted/);
        else assert.equal(submit().status,'success');
        assert.equal(regs.length,2);
        assert.equal(created.length,1);
        assert.equal(created[0].trashed,false);
        assert.equal(JSON.parse(regs[1][8]).at(-1).documents[0].url,created[0].getUrl());
        assert(regs[1][6].includes(created[0].getUrl()));
        ctx.getOrCreateSheet=original;
        if(operation==='create')assert.equal(submit().status,'duplicate');
        else assert.throws(submit,/menunggu perbaikan/);
        assert.equal(created.length,1);
      } finally { ctx.getOrCreateSheet=original; }
    });
  }
}
fs.writeFileSync(__dirname+'/../test-results/backend-feature-results.json',JSON.stringify({checks,passed:checks.length},null,2));
