// Fabrique public/cgl-artois-loc-v2.2.pdf à partir du texte CGL22 et de l'objet LEGAL de index.html :
// le PDF joint au contrat est donc exactement le texte affiché sur le site. Usage : node cgl-pdf.js
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const grab=re=>{const m=src.match(re);if(!m)throw new Error('introuvable : '+re);return m[1]};
const CGL22=JSON.parse(grab(/const CGL22=(\[[\s\S]*?\]);\n/));
const LEGAL=new Function('CONTACT','return '+grab(/const LEGAL=(\{[\s\S]*?\n\});/))('artoislocation@gmail.com');
const fr=d=>d.split('-').reverse().join('/');
const med=[LEGAL.mediateur.nom,LEGAL.mediateur.adresse,LEGAL.mediateur.site].filter(Boolean).join(', ');
const LAB={DATE:'date de publication',SIREN:'numéro SIREN',TVA:'numéro de TVA intracommunautaire',ASSUREUR:"nom de l'assureur et n° de police",MEDIATEUR:'nom, adresse et site du médiateur'};
const VAL={DATE:LEGAL.vDate?fr(LEGAL.vDate):'',SIREN:LEGAL.siren||'',TVA:LEGAL.tva||'',ASSUREUR:LEGAL.assurance||'',MEDIATEUR:med};
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const H=t=>esc(t).replace(/\{(DATE|SIREN|TVA|ASSUREUR|MEDIATEUR)\}/g,(_,k)=>VAL[k]?esc(VAL[k]):'<mark>[à compléter : '+LAB[k]+']</mark>');
let body='',ul=[];const fl=()=>{if(ul.length){body+='<ul>'+ul.map(x=>'<li>'+x+'</li>').join('')+'</ul>';ul=[]}};
CGL22.forEach(([k,t],i)=>{if(k==='li'){ul.push(H(t));return}fl();if(i===0){body+='<p class="v">'+H(t)+'</p>';return}body+=k==='h1'?'<h2>'+H(t)+'</h2>':k==='h2'?'<h3>'+H(t)+'</h3>':'<p>'+H(t)+'</p>'});fl();
const html='<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><style>@page{size:A4;margin:16mm 15mm}body{font:10pt/1.45 Arial,Helvetica,sans-serif;color:#18181a}h1{font-size:16pt;margin:0 0 2mm}.s{margin:0;color:#333}.v{color:#555;margin:1mm 0 5mm}h2{font-size:12pt;border-bottom:.6mm solid #fe6901;padding-bottom:1mm;margin:6mm 0 2mm}h3{font-size:10.5pt;margin:4mm 0 1mm;break-after:avoid}p{margin:0 0 2mm;text-align:justify}ul{margin:0 0 2mm 5mm;padding:0}mark{background:#ffe680}</style><body><h1>Conditions générales de location et de vente</h1><p class="s">Artois Loc – SAS au capital de 1 000 € – 7 rue Ernest Letombe, 62210 Avion – 07 83 66 48 02 – artoislocation@gmail.com</p>'+body+'</body></html>';
(async()=>{const {chromium}=require('playwright');const b=await chromium.launch();const p=await b.newPage();await p.setContent(html);
  const out=path.join(__dirname,'public','cgl-artois-loc-v'+LEGAL.version+'.pdf');
  await p.pdf({path:out,format:'A4',printBackground:true,displayHeaderFooter:true,headerTemplate:'<span></span>',footerTemplate:'<div style="font:8pt Arial;color:#777;width:100%;text-align:center">Artois Loc · Conditions générales version '+LEGAL.version+' · page <span class="pageNumber"></span>/<span class="totalPages"></span></div>',margin:{top:'16mm',bottom:'18mm',left:'15mm',right:'15mm'}});
  await b.close();console.log('PDF :',out,fs.statSync(out).size,'octets');})();
