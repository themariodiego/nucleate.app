const fs=require('node:fs'), zlib=require('node:zlib');
const root='apps/web/dist/client/',html=fs.readFileSync(root+'index.html','utf8');
const shell=Array.from(html.matchAll(/="\/(assets\/[^"]+\.js)"/g),m=>m[1]);
if(!shell.length)throw Error('Missing initial JavaScript');
const bytes=f=>zlib.gzipSync(fs.readFileSync(root+f)).length;
const routes=fs.readdirSync(root+'assets').filter(f=>f.endsWith('.js')).map(f=>'assets/'+f).filter(f=>!shell.includes(f)).map(f=>({name:f,bytes:bytes(f)})).sort((a,b)=>b.bytes-a.bytes);
console.log(JSON.stringify({shellBytes:shell.reduce((n,f)=>n+bytes(f),0),largestRouteBytes:routes[0].bytes,largestRoute:routes[0].name}));