// Uso: npm run build && node scripts/bundle-report.mjs [--budget=160]
// Con --budget=N termina con error si alguna ruta pasa de N KB gzip (útil en CI).
// Muestra el JS del cliente (KB gzip) que descarga cada ruta, ordenado de mayor a menor.
// No incluye React/Next (chunks compartidos, ~70-100 KB gzip). Úsalo para comparar antes/después.
import process from 'node:process'
const budgetArg = process.argv.find((a) => a.startsWith('--budget='))
const budget = budgetArg ? Number(budgetArg.split('=')[1]) : null
process.chdir(new URL('../.next', import.meta.url).pathname)
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const root='server/app'; const out=[];
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name); if(e.isDirectory()) walk(p); else if(e.name==='page_client-reference-manifest.js') out.push(p);}}
walk(root);
const cache={};
const size=f=>cache[f]??=(()=>{try{const b=fs.readFileSync(f);return [b.length,zlib.gzipSync(b,{level:9}).length]}catch{return [0,0]}})();
const rows=[];
for(const m of out){
  const txt=fs.readFileSync(m,'utf8');
  const files=new Set([...txt.matchAll(/static\/chunks\/[A-Za-z0-9_\-\.~]+\.js/g)].map(x=>x[0]));
  let raw=0,gz=0; for(const f of files){const [r,g]=size(f);raw+=r;gz+=g;}
  rows.push([path.dirname(m).replace('server/app','')||'/',files.size,Math.round(raw/1024),Math.round(gz/1024)]);
}
rows.sort((a,b)=>b[3]-a[3]);
console.log('ruta | chunks | KB crudo | KB gzip');
for(const r of rows) console.log(r.join(' | '));
if (budget !== null) {
  const over = rows.filter((r) => r[3] > budget)
  if (over.length > 0) {
    console.error(`\nPresupuesto de ${budget} KB gzip superado en: ${over.map((r) => `${r[0]} (${r[3]} KB)`).join(', ')}`)
    process.exit(1)
  }
  console.log(`\nTodas las rutas están dentro del presupuesto de ${budget} KB gzip.`)
}
