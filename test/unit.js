const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const {Vault}=require('../app/src/vault'),csv=require('../app/src/csv'),totp=require('../app/src/totp');
(async()=>{
 const d=fs.mkdtempSync(os.tmpdir()+'/v-');let v=new Vault(d);
 await assert.rejects(v.create('short'));v=new Vault(d);
 await v.create('correct horse');const id=v.upsert({handle:'@Foo',xPassword:'S3cret!pw'});
 assert(!fs.readFileSync(v.file,'utf8').includes('S3cret'));assert.throws(()=>v.upsert({handle:'foo'}));
 assert.equal(JSON.stringify(v.list()).includes('S3cret'),false);
 v.lock();assert.throws(()=>v.list());await assert.rejects(v.unlock('nope nope'),/Wrong/);await v.unlock('correct horse');assert.equal(v.get(id).xPassword,'S3cret!pw');
 // tamper
 const raw=fs.readFileSync(v.file,'utf8'),o=JSON.parse(raw);const c=Buffer.from(o.data.ct,'base64');c[5]^=1;o.data.ct=c.toString('base64');
 await assert.rejects(Vault.decrypt(JSON.stringify(o),'correct horse'));
 // merge
 v.collect({handle:'foo',name:'Foo',browserEmail:'g@x.io'},{app:'chrome',dir:'Default'});let a=v.get(id);assert.equal(a.email,'g@x.io');assert(a.emailGuess);
 v.collect({handle:'foo',email:'real@x.io'},{app:'chrome',dir:'Default'});assert.equal(v.get(id).email,'real@x.io');
 v.collect({handle:'foo',email:'other@x.io'},{app:'chrome',dir:'Default'});assert.equal(v.get(id).email,'real@x.io');assert.equal(v.get(id).xPassword,'S3cret!pw');
 // change pw + restore
 fs.copyFileSync(v.file,d+'/b');await v.setPassword('another pass');v.lock();await assert.rejects(v.unlock('correct horse'));await v.unlock('another pass');
 v.remove(id);assert.equal(v.list().length,0);await assert.rejects(v.restore(fs.readFileSync(d+'/b','utf8'),'bad'));await v.restore(fs.readFileSync(d+'/b','utf8'),'correct horse');assert.equal(v.list().length,1);
 // totp RFC 6238
 assert.equal(totp.code('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',59000).code,'287082');assert.equal(totp.code('not valid!'),null);
 const {logins,ignored}=csv.logins('name,url,username,password,note\nx,https://x.com/login,foo,"a,""b",\nx,https://twitter.com/,foo,zzz,\nx,https://x.com/,newguy,q,\nx,https://x.com/,who@x.io,q,\ng,https://accounts.google.com/,real@x.io,mp,\nb,https://bank.com,me,pp,\n');
 assert.equal(ignored,1);const p=csv.plan(logins,[v.get(id)]);assert.equal(p.length,5);assert.equal(p[0].password,'a,"b');assert(p.find(i=>i.password==='zzz').conflict);assert(p.find(i=>i.username==='who@x.io').unmatched);assert.equal(p[4].field,'emailPassword');

 // merge from a second vault
 const d2=fs.mkdtempSync(os.tmpdir()+'/w-');let w=new Vault(d2);await w.create('win pass phrase');
 w.upsert({handle:'foo',emailPassword:'from-win'}); // already on main (by handle)
 w.upsert({handle:'win_only',name:'Win Only',xPassword:'wp',email:'w@x.io'});
 const mergeFile=d2+'/m';fs.copyFileSync(w.file,mergeFile);
 // main vault v currently has 1 account (maya_builds via restore of b), unlocked as 'correct horse'
 const before=v.list().length;const res=await v.merge(fs.readFileSync(mergeFile,'utf8'),'win pass phrase');
 assert.equal(res.added,1);assert.equal(v.list().length,before+1);
 const f=v.data.accounts.find(a=>a.handle==='foo');assert.equal(f.emailPassword,'from-win'); // blank filled
 assert.equal(f.xPassword,'S3cret!pw'); // existing kept
 const wo=v.data.accounts.find(a=>a.handle==='win_only');assert.equal(wo.email,'w@x.io');
 await assert.rejects(v.merge(fs.readFileSync(mergeFile,'utf8'),'wrong pass'));
 console.log('merge ok');

 // groups + non-X entry
 const gid=v.groupAdd('Gmail');assert.equal(v.groups().length,1);
 const gmailId=v.upsert({name:'My Gmail',email:'me@gmail.com',xPassword:'gpass',group:gid}); // no handle
 const gm=v.get(gmailId);assert.equal(gm.handle,'');assert.equal(gm.group,gid);assert.equal(gm.name,'My Gmail');
 assert.throws(()=>v.upsert({xPassword:'x'})); // neither handle nor name
 assert.equal(v.groups().find(g=>g.id===gid).count,1);
 v.upsert({id:gmailId,group:''});assert.equal(v.get(gmailId).group,null); // ungroup
 v.upsert({id:gmailId,group:gid});
 const bad=v.upsert({handle:'solo_x'});assert.equal(v.get(bad).group,null); // unknown group -> null handled
 v.groupRemove(gid);assert.equal(v.get(gmailId).group,null);assert.equal(v.groups().length,0); // entry survives
 // merge carries groups by name
 const d3=fs.mkdtempSync(os.tmpdir()+'/g-');let g2=new Vault(d3);await g2.create('merge me pass');
 const fb=g2.groupAdd('Facebook');g2.upsert({name:'FB Page',email:'fb@x.io',group:fb});
 const mf=d3+'/mm';fs.copyFileSync(g2.file,mf);
 const r2=await v.merge(fs.readFileSync(mf,'utf8'),'merge me pass');assert.equal(r2.added,1);
 const fbg=v.groups().find(g=>g.name==='Facebook');assert(fbg);const fbacc=v.data.accounts.find(a=>a.name==='FB Page');assert.equal(fbacc.group,fbg.id);
 console.log('groups ok');
 console.log('unit ok');process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
