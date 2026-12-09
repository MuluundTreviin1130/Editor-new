// Run against a Firestore emulator. The source project and all fixture accounts are local.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(process.env.FIREBASE_TEST_MODULES?path.resolve(process.env.FIREBASE_TEST_MODULES,'package.json'):import.meta.url);
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {setDoc,getDoc,deleteDoc,doc,collection,getDocs,query,where}=require('firebase/firestore');
const endpoint=process.env.FIRESTORE_EMULATOR_HOST;if(!endpoint)throw Error('FIRESTORE_EMULATOR_HOST muss auf einen lokalen Firestore-Emulator zeigen.');
const [host,port]=endpoint.split(':');
if(!['localhost','127.0.0.1'].includes(host))throw Error('Dieses Skript benötigt einen lokalen Emulator.');
const env=await initializeTestEnvironment({projectId:'demo-editor-review',firestore:{host,port:Number(port),rules:await fs.readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});
try{
  const project='qa-'+Date.now(),markPath='workspaces/'+project+'/readingMarks/example';
  await env.withSecurityRulesDisabled(async context=>{
    for(const [uid,role] of [['author','editor'],['other','editor'],['reader','viewer'],['owner','owner']])await setDoc(doc(context.firestore(),'workspaces',project,'members',uid),{uid,role,projectId:project});
  });
  const session=uid=>env.authenticatedContext(uid,{email_verified:true}).firestore();
  const writer=session('author'),viewer=session('reader'),owner=session('owner');
  const data={sourceKey:'10.1234/qa',authorUid:'author',page:4,quote:'Markierte Testpassage',note:'Beleg',tags:'Test'};
  await assertSucceeds(setDoc(doc(writer,markPath),data));
  const shared=await assertSucceeds(getDoc(doc(viewer,markPath)));
  assert.equal(shared.data().quote,data.quote);assert.equal(shared.data().pdfUrl,undefined);
  await assertSucceeds(getDocs(query(collection(viewer,'workspaces',project,'readingMarks'),where('sourceKey','==',data.sourceKey))));
  await assertFails(getDoc(doc(session('outsider'),markPath)));
  await assertFails(setDoc(doc(viewer,markPath),{...data,authorUid:'reader'}));
  await assertFails(setDoc(doc(session('other'),markPath),{...data,authorUid:'other'}));
  await assertFails(setDoc(doc(writer,markPath),{...data,pdfUrl:'private-file'}));
  await assertSucceeds(setDoc(doc(writer,markPath),{...data,note:'Überarbeitet'}));
  await assertSucceeds(deleteDoc(doc(owner,markPath)));
  assert.equal((await getDoc(doc(viewer,markPath))).exists(),false);
  console.log('Firestore-Rollen, Eigentümerschaft, Widerruf und Trennung der PDF-Datei geprüft.');
}finally{await env.cleanup();}
