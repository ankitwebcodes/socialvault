const {_electron,chromium}=require('playwright-core');const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const home=fs.mkdtempSync(os.tmpdir()+'/h-'),bin=home+'/bin';fs.mkdirSync(bin);
 for(const b of ['google-chrome','brave-browser']){fs.writeFileSync(`${bin}/${b}`,`#!/bin/sh\nprintf '%s\\n' "$*" >> ${home}/opened\n`,{mode:0o755});}
 const ls=(d,c)=>{fs.mkdirSync(d,{recursive:true});fs.writeFileSync(d+'/Local State',JSON.stringify({profile:{info_cache:c}}))};
 ls(home+'/.config/google-chrome',{'Default':{name:'Personal',user_name:'maya.test@example.com'},'Profile 1':{name:'Client work',user_name:''}});
 ls(home+'/.config/BraveSoftware/Brave-Browser',{'Default':{name:'Crypto',user_name:''},'Profile 2':{name:'Memes',user_name:''}});
 const env={...process.env,HOME:home,XDG_CONFIG_HOME:home+'/.config',PATH:bin+':'+process.env.PATH};
 const app=await _electron.launch({executablePath:path.resolve('node_modules/electron/dist/electron'),args:['--no-sandbox','app'],env,colorScheme:null});
 const w=await app.firstWindow();const errs=[];w.on('pageerror',e=>errs.push(e.message));w.on('console',m=>m.type()==='error'&&errs.push(m.text()));
 await w.setViewportSize({width:1240,height:820});
 const shot=n=>w.screenshot({path:`shots/${n}.png`});
 await w.waitForSelector('#gate');await w.fill('#p1','correct horse battery');await w.fill('#p2','correct horse battery');await sleep(500);await shot('01-create');
 await w.click('#gate .hot');await w.waitForSelector('.paths');await shot('02-empty');
 await w.click('.path.main1');await w.waitForSelector('.prow');
 // real browser with the plugin and a stand-in for X
 const ext=home+'/SocialVault/Browser Plugin';assert(fs.existsSync(ext+'/manifest.json'));
 const ctx=await chromium.launchPersistentContext(home+'/prof',{executablePath:'/usr/bin/google-chrome',headless:false,args:['--no-sandbox',`--load-extension=${ext}`,`--disable-extensions-except=${ext}`]});
 const acct={h:'maya_builds',name:'Maya Builds',email:'maya@studio.example',in:true};
 const nav=()=>acct.in?`<a data-testid="AppTabBar_Profile_Link" href="/${acct.h}">Profile</a><button data-testid="SideNav_AccountSwitcher_Button"><img src="https://pbs.twimg.com/profile_images/1/a_normal.png"><span>${acct.name}</span><span>@${acct.h}</span></button>`:'<p>Log in</p>';
 await ctx.route('https://x.com/**',r=>{const u=new URL(r.request().url());r.fulfill({contentType:'text/html',body:`<body><script>window.__INITIAL_STATE__={"entities":{"users":{"entities":{"${acct.id||9}":{"id_str":"${acct.id||9}","screen_name":"${acct.h}","name":"${acct.name}","followers_count":12840}}}}};window.__META_DATA__={};</script>${nav()}<main>${u.pathname==='/settings/email'&&acct.email?`<label>Current<input disabled value="${acct.email}"></label>`:''}</main>`})});
 await ctx.route('https://pbs.twimg.com/**',r=>r.fulfill({contentType:'image/png',body:fs.readFileSync('app/plugin/icons/48.png')}));
 const last=()=>fs.existsSync(home+'/opened')?fs.readFileSync(home+'/opened','utf8').trim().split('\n').pop():'';
 async function collect(row){const before=last();await w.locator('.prow',{hasText:row}).locator('button').click();for(let i=0;i<30&&last()===before;i++)await sleep(100);const l=last();const pg=await ctx.newPage();await pg.goto(l.split(' ').pop());return [pg,l];}
 let [pg,l]=await collect('Personal');console.log(l.replace(/n=.*/,'n=…'));
 await w.locator('.prow',{hasText:'Personal'}).locator('text=@maya_builds').first().waitFor({timeout:25000});
 await pg.waitForURL('**/settings/email');await sleep(2500);
 let list=await w.evaluate(()=>sv.call('accounts'));console.log(list.map(a=>[a.handle,a.name,a.email,a.emailGuess,a.followers,a.xid,(a.avatar||'').length,a.browser]));
 assert.equal(list[0].email,'maya@studio.example');
 await shot('03-collect');
 // signed out
 acct.in=false;let [p2]=await collect('Crypto');await w.locator('text=Not signed in to X').waitFor({timeout:30000});
 acct.in=true;Object.assign(acct,{id:12,h:'chain_dev',name:'Chain Dev',email:''});await p2.goto('https://x.com/home');await w.locator('.prow',{hasText:'Crypto'}).locator('text=@chain_dev').first().waitFor({timeout:20000});console.log('sign-in resume ok');
 // popup
 const sw=ctx.serviceWorkers()[0];const id=sw.url().split('/')[2];console.log('ext id',id);
 const pop=await ctx.newPage();await pop.setViewportSize({width:320,height:560});await pop.goto(`chrome-extension://${id}/popup.html`);await sleep(500);console.log('popup non-x tab:',await pop.innerText('#msg'));
 // direct API attacks
 const http=require('http');const post=(p,h,b)=>new Promise(r=>{const q=http.request({host:'127.0.0.1',port:47831,path:p,method:'POST',headers:h},s=>{s.resume();r(s.statusCode)});q.end(b)});
 const O={origin:'chrome-extension://'+id};
 console.log('no origin',await post('/api/pair',{},'{}'),'web origin',await post('/api/pair',{origin:'https://evil.com'},'{}'),'bad host',await post('/api/pair',{...O,host:'evil.com'},'{}'),'bad token',await post('/api/collect',O,'{"token":"x"}'),'bad nonce',await post('/api/pair',O,'{"n":"x"}'));
 // seed more accounts and look at screens
 await w.evaluate(async()=>{const s=(o)=>sv.call('save',o);const l=await sv.call('accounts');const m=l.find(a=>a.handle==='maya_builds').id;
  await s({id:m,xPassword:'Tr0ub4dor&3',emailPassword:'mailpass-1',totp:'GEZDGNBVGY3TQOJQ',tags:['main'],fav:true,phone:'+1 555 0100'});
  await s({handle:'pixel_peddler',name:'Pixel Peddler',email:'pixel@example.com',xPassword:'x',tags:['client'],browser:{app:'chrome',dir:'Profile 1'}});
  await s({handle:'dailymemedesk',name:'Daily Meme Desk With A Very Long Name',email:'memes@example.com',xPassword:'y',emailPassword:'z',tags:['fun'],browser:{app:'brave',dir:'Profile 2'}});
  await s({handle:'nightowl_notes',name:'',email:'owl@example.com',tags:['client']});await s({handle:'tinystartups_hq',name:'Tiny Startups',xPassword:'q'});});
 await w.click('.nav >> text=Accounts');await w.waitForSelector('.grid');await sleep(3000);await shot('04-cards');
 await w.click('.pass .body >> nth=0');await sleep(1500);await w.click('[data-act=reveal][data-f=xPassword]');await sleep(500);await shot('05-drawer');
 assert(await w.locator('text=Tr0ub4dor&3').count());
 await w.click('.drawer [data-f=xPassword][data-act=copy]');assert.equal(await app.evaluate(({clipboard})=>clipboard.readText()),'Tr0ub4dor&3');
 await w.click('.drawer [data-act=launch]');await sleep(500);console.log(last());
 await w.click('.drawer [data-act=edit] >> nth=0');await sleep(400);await shot('06-edit');await w.click('[data-act=canceledit] >> nth=0');await w.keyboard.press('Escape');
 await w.click('[data-v=table]');await sleep(2600);await shot('07-table');await w.click('[data-v=cards]');
 const f=home+'/pw.csv';fs.writeFileSync(f,'name,url,username,password,note\nx,https://x.com/login,chain_dev,"a,b",\nx,https://x.com/,maya_builds,different,\nx,https://x.com/,brandnew_acc,q,\nx,https://x.com/,memes@example.com,q,\nx,https://x.com/,lost@example.com,q,\ng,https://accounts.google.com/,pixel@example.com,mp,\nb,https://bank.com,me,pp,\n');
 await w.click('.nav >> text=Import');await sleep(200);await shot('08-import');
 await app.evaluate(({dialog},f)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[f]})},f);await w.click('[data-act=pickcsv]');await w.waitForSelector('table');await shot('09-check');
 await w.click('[data-act=docsv]');await w.waitForSelector('[data-act=delcsv]');await shot('10-imported');await w.click('[data-act=delcsv]');await sleep(300);assert(!fs.existsSync(f));
 await w.click('.nav >> text=Settings');await sleep(200);await w.click('[data-v=dark]');await sleep(3000);await shot('11-settings-dark');
 await w.click('.nav >> text=Accounts');await sleep(300);await shot('12-cards-dark');await w.setViewportSize({width:860,height:600});await sleep(200);await shot('13-small');

 // --- groups + non-X entry ---
 await w.click('.gnav.add');await w.waitForSelector('.modal');await w.fill('.modal #o','Gmail');await w.click('.modal .hot');
 await w.locator('.gnav[data-g]:not(.add)',{hasText:'Gmail'}).waitFor();await sleep(1500);await shot('17-group-empty');
 await w.click('.top [data-act=add]');await w.waitForSelector('#edit');
 await w.fill('#edit [name=name]','My Gmail');await w.fill('#edit [name=email]','me@gmail.com');await w.fill('#edit [name=xPassword]','gmailpass');
 assert.equal(await w.inputValue('#edit [name=group] >> nth=0').catch(()=>null) ,await w.evaluate(()=>document.querySelector('[name=group]').value)); // group preselected to Gmail
 await w.click('#edit .formfoot .hot');await sleep(600);
 let gl=(await w.evaluate(()=>sv.call('accounts'))).find(x=>x.name==='My Gmail');
 console.log('gmail entry handle=',JSON.stringify(gl.handle),'grouped=',gl.group!=null,'email=',gl.email);
 assert.equal(gl.handle,'');assert(gl.group);
 await w.locator('.pass .nm',{hasText:'My Gmail'}).waitFor();await sleep(1500);await shot('18-group-cards');
 assert.equal((await w.locator('.pass',{hasText:'My Gmail'}).locator('.ln').innerText()).trim(),'me@gmail.com'); // sub-line is the email, not @handle
 await w.click('.pass .body >> nth=0');await sleep(800);await shot('19-nonx-drawer');
 assert(await w.locator('.drawer h3',{hasText:'Login'}).count());
 await w.keyboard.press('Escape');
 // rename+recolor the group
 await w.click('.gnav[data-g]:not(.add) .gedit >> nth=0');await w.waitForSelector('.swatches');await w.fill('.modal #o','Gmail accounts');await w.click('.modal .sw.c4');await w.click('.modal .hot');await sleep(600);
 assert(await w.locator('.gnav',{hasText:'Gmail accounts'}).count());
 console.log('group rename ok');
 await w.click('.gnav[data-g=""]');await sleep(400); // back to All
 await w.click('.side [data-act=lock]');await w.waitForSelector('#gate');await sleep(300);await shot('14-locked');
 assert(await w.evaluate(()=>sv.call('accounts').then(()=>false,()=>true)));
 console.log('locked api',await post('/api/pair',O,'{"n":"x"}'));
 await w.setViewportSize({width:1240,height:820});await w.fill('#p1','wrong');await w.click('#gate .hot');await w.locator('text=Wrong master').waitFor();await w.fill('#p1','correct horse battery');await w.click('#gate .hot');await w.waitForSelector('.grid');console.log('accounts',await w.locator('.pass').count());
 const vf=fs.readFileSync(home+'/.config/SocialVault/vault.svault','utf8');assert(!/maya|Tr0ub/.test(vf));
 // popup against the real X tab, by pretending it is the active one
 const x=await ctx.newPage();await x.goto('https://x.com/home');await sleep(1500);
 await pop.addInitScript(()=>{const q=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async()=>(await q({url:'https://x.com/*'})).slice(-1)});await pop.reload();await pop.waitForSelector('#form:not([hidden])');await pop.fill('#xPassword','typed-pass');await sleep(300);await pop.screenshot({path:'shots/15-popup.png'});await pop.click('#save');await pop.locator('text=Saved to your vault').waitFor();
 assert.equal(await w.evaluate(async()=>{const a=(await sv.call('accounts')).find(a=>a.handle==='chain_dev');return sv.call('reveal',a.id,'xPassword')}),'typed-pass');
 // collect all (one connected here is simulated through the same browser)
 await w.click('.nav >> text=Collect');await sleep(300);const b4=last();await w.click('[data-act=collectall]');for(let k=0;k<2;k++){let u;for(let i=0;i<100;i++){u=last();if(u!==b4&&u!==global.prev)break;await sleep(200)}global.prev=u;const q=await ctx.newPage();await q.goto(u.split(' ').pop());}
 await w.locator('text=/Finished/').waitFor({timeout:60000});console.log(await w.innerText('#toasts'));
 // no plugin: install page
 const plain=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const pp=await plain.newPage();const n=await w.evaluate(()=>sv.call('collect','chrome','Profile 1'));await pp.goto('http://127.0.0.1:47831/link?n='+n);await sleep(2000);await pp.screenshot({path:'shots/16-install.png'});
 console.log('page errors',errs);await plain.close();await ctx.close();await app.close();process.exit();
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
