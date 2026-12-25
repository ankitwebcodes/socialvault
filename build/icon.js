const {chromium}=require('playwright-core');const fs=require('fs');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const ticks=[...Array(24)].map((_,i)=>`<rect x="507" y="190" width="10" height="${i%2?34:58}" rx="5" fill="#111b21" transform="rotate(${i*15} 512 512)"/>`).join('');
const grips=[0,72,144,216,288].map(a=>`<rect x="488" y="335" width="48" height="112" rx="24" fill="#fff" transform="rotate(${a} 512 512)"/>`).join('');
const svg=(pad)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${pad?'0 0 1024 1024':'90 90 844 844'}"><rect x="100" y="100" width="824" height="824" rx="186" fill="#dce4e8"/><circle cx="512" cy="512" r="350" fill="#fff"/>${ticks}<circle cx="512" cy="512" r="225" fill="#d9480f"/>${grips}<circle cx="512" cy="512" r="42" fill="#fff"/></svg>`;
for(const [s,o,pad] of [[1024,'build/1024.png',1],[512,'build/512.png',1],[256,'build/256.png',1],[128,'build/128.png',1],[48,'app/plugin/icons/48.png',0],[128,'app/plugin/icons/128.png',0]]){const p=await b.newPage({viewport:{width:s,height:s}});await p.setContent(`<style>body{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>${svg(pad)}`);await p.screenshot({path:o,omitBackground:true});}
await b.close()})()
