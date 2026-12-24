// Vuelve a crear los paisajes de src/fondos. Uso: node scripts/fondos/generar.mjs (Windows, usa Edge)
import os from 'node:os';import path from 'node:path'
const here=import.meta.dirname,out=path.join(here,'../../src/fondos')
import http from 'node:http';import fs from 'node:fs';import {spawn} from 'node:child_process'
const jobs=['lago','amanecer','valle'].flatMap(n=>[[n,'day'],[n,'night']]);let left=jobs.length
const sv=http.createServer((q,r)=>{if(q.method==='POST'){const n=q.url.split('?')[1].replace(/[^a-z-]/g,''),c=[];q.on('data',d=>c.push(d)).on('end',()=>{const b=Buffer.concat(c);fs.writeFileSync(path.join(out,n+'.webp'),b);console.log(n,(b.length/1024|0)+' KB');r.end();if(!--left)setTimeout(()=>{ed.kill();process.exit()},300)});return}
 if(q.url==='/scene.js'){r.setHeader('content-type','text/javascript');return r.end(fs.readFileSync(path.join(here,'scene.js')))}
 r.setHeader('content-type','text/html');r.end(`<script>for(const j of ${JSON.stringify(jobs)}){new Worker('/scene.js').postMessage(j)}</script>`)}).listen(4899,'127.0.0.1')
const ed=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--user-data-dir='+path.join(os.tmpdir(),'glass-fondos'),'http://127.0.0.1:4899/'],{stdio:'ignore'})
setTimeout(() => {console.log('tiempo agotado');ed.kill();process.exit(1)},100000)
