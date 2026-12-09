import fs from 'node:fs';
import {createRequire} from 'node:module';
import express from 'express';
import { PDFDocument } from 'pdf-lib';
import {feature} from 'topojson-client';
import countries from 'i18n-iso-countries';
import {requireAuthIfEnabled} from './security.js';
const require=createRequire(import.meta.url);
let world;
export function registerResearchGraphics(app){
  app.get('/graphics/world',(_req,res)=>{
    if(!world){
      const topo=JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-110m.json'),'utf8'));
      world=feature(topo,topo.objects.countries).features.filter(f=>f.properties.name!=='Antarctica').map(f=>{
        const polygons=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
        const path=polygons.flatMap(rings=>rings.map(ring=>ring.map(([lon,lat],i)=>(i?'L':'M')+(400+lon*2.15).toFixed(1)+' '+(253-lat*2.47).toFixed(1)).join('')+'Z')).join('');
        return {code:countries.numericToAlpha2(f.id)||'',name:f.properties.name,path};
      });
    }
    res.json(world);
  });
  app.post('/graphics/pdf',requireAuthIfEnabled,express.raw({type:'image/png',limit:'12mb'}),async(req,res)=>{
    try{
      const widthMm=Math.min(300,Math.max(30,Number(req.query.width)||180));
      const pdf=await PDFDocument.create(),img=await pdf.embedPng(req.body);
      const width=widthMm*72/25.4,height=width*img.height/img.width;
      const page=pdf.addPage([width,height]);page.drawImage(img,{x:0,y:0,width,height});
      res.type('application/pdf').send(Buffer.from(await pdf.save()));
    }catch{res.status(400).json({message:'PNG-Grafik konnte nicht in ein PDF übernommen werden.'});}
  });
}
