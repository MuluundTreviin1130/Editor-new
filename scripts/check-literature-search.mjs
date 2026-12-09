import fs from 'node:fs/promises';
import {searchLiterature} from '../server/services.js';
const cases=[
  ['Informationstheorie','A mathematical theory of communication','10.1002/j.1538-7305.1948.tb01338.x','information theory communication channel capacity'],
  ['Psychologie','Self-efficacy: Toward a unifying theory of behavioral change','10.1037/0033-295x.84.2.191','self-efficacy perceived capability behavioral change'],
  ['Statistik','Controlling the False Discovery Rate: A Practical and Powerful Approach to Multiple Testing','10.1111/j.2517-6161.1995.tb02031.x','multiple testing false discovery rate adjustment']
];
const rows=[];
for(const [discipline,title,doi,topic] of cases){
  for(const [strategy,query] of Object.entries({DOI:doi,Titel:title,Fachbegriffe:topic})){
    const result=await searchLiterature(query,{perPage:50});
    const rank=result.hits.findIndex(h=>h.doi?.toLowerCase()===doi);
    rows.push({discipline,strategy,query,expected:doi,rank:rank<0?null:rank+1,sources:result.hits[rank]?.databases||[],services:result.databases.map(({id,status,count,queried})=>({id,status,count,queried}))});
  }
}
const out=JSON.stringify({date:new Date().toISOString(),rows},null,2);
if(process.argv[2])await fs.writeFile(process.argv[2],out);else console.log(out);
