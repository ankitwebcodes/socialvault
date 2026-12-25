'use strict';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
exports.linkPage = (p, nonce) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Connect to SocialVault</title>
<style nonce="${nonce}">
:root{--bg:#e8edf0;--card:#fff;--ink:#111b21;--soft:#53636d;--line:#d3dce1;--hot:#d9480f;--ok:#0b7a5c}
@media(prefers-color-scheme:dark){:root{--bg:#0e1418;--card:#172026;--ink:#eaf0f3;--soft:#9db0bb;--line:#2a373f;--hot:#ff7a45;--ok:#48c9a0}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:32px 20px;background:var(--bg);color:var(--ink);font:16px/1.55 -apple-system,"Segoe UI",system-ui,sans-serif}
main{width:min(600px,100%);background:var(--card);border:1px solid var(--line);border-radius:20px;padding:36px}
h1{font-size:28px;line-height:1.15;letter-spacing:-.02em;margin:0 0 8px;text-wrap:balance}p{margin:0;color:var(--soft)}
ol{list-style:none;margin:28px 0 0;padding:0;counter-reset:s}li{counter-increment:s;position:relative;padding:0 0 22px 46px}
li:before{content:counter(s);position:absolute;left:0;top:-2px;width:30px;height:30px;border-radius:50%;border:2px solid var(--hot);color:var(--hot);font-weight:700;display:grid;place-items:center;font-size:14px}
li b{display:block}button{font:600 14px/1 inherit;font-family:inherit;margin-top:10px;padding:11px 15px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}
button:hover{border-color:var(--hot)}button:focus-visible{outline:3px solid var(--hot);outline-offset:2px}
code{font:14px ui-monospace,Menlo,monospace;background:var(--bg);padding:3px 7px;border-radius:6px}
[data-view]{display:none}[data-state=install] [data-view=install],[data-state=wait] [data-view=wait],[data-state=error] [data-view=error],[data-state=gone] [data-view=gone]{display:block}
.bar{height:5px;border-radius:3px;background:var(--line);overflow:hidden;margin-top:24px}.bar:after{content:"";display:block;height:100%;width:35%;background:var(--ok);animation:m 1.2s infinite ease-in-out alternate}@keyframes m{to{transform:translateX(190%)}}
@media(prefers-reduced-motion:reduce){.bar:after{animation:none;width:100%}}
</style></head><body data-state="${p ? 'wait' : 'gone'}"><main>
<div data-view="gone"><h1>This link has expired</h1><p>Go back to SocialVault and click Collect again.</p></div>
${p ? `<div data-view="wait"><h1>Connecting ${esc(p.browser)} profile “${esc(p.name)}”</h1><p>X opens here in a moment.</p><div class="bar"></div></div>
<div data-view="error"><h1 id="err">Unlock SocialVault first</h1><p>Then try again.</p><button id="retry">Try again</button></div>
<div data-view="install"><h1>Add the plugin to “${esc(p.name)}”</h1><p>You do this once in each profile. It takes about 20 seconds.</p>
<ol><li><b>Open the extensions page</b>Paste this into a new tab: <code>chrome://extensions</code><br><button id="copy">Copy address</button></li>
<li><b>Turn on Developer mode</b>The switch is at the top right of that page.</li>
<li><b>Drag the plugin folder onto that page</b>The folder is called “Browser Plugin”.<br><button id="folder">Show the folder</button></li></ol>
<p>This page continues by itself once the plugin is added.</p></div>` : ''}
</main>${p ? `<script nonce="${nonce}">
const $=i=>document.getElementById(i),n=new URLSearchParams(location.search).get('n');
setTimeout(()=>{if(!document.documentElement.dataset.sv)document.body.dataset.state='install'},1500);
new MutationObserver(()=>{const d=document.documentElement.dataset;if(d.sv==='error'){$('err').textContent=d.svMessage;document.body.dataset.state='error'}else document.body.dataset.state='wait'}).observe(document.documentElement,{attributes:true});
$('copy').onclick=async e=>{await navigator.clipboard.writeText('chrome://extensions');e.target.textContent='Copied'};
$('folder').onclick=()=>fetch('/page/folder',{method:'POST',body:JSON.stringify({n})});
$('retry').onclick=()=>location.reload();
</script>` : ''}</body></html>`;
