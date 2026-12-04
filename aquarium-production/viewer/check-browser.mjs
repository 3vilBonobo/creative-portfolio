// Run with Node 22, the installed Three.js directory and the Chrome executable.
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import assert from 'node:assert/strict';

const here=path.dirname(fileURLToPath(import.meta.url));
const [three,chrome]=process.argv.slice(2);
if (!three || !chrome) throw Error('Expected paths to Three.js and Chrome.');
const port=Number(process.env.AQUARIUM_PORT || 4189);
const origin='http://127.0.0.1:'+port;
const full = process.argv.includes('--environment');
const filename = full ? 'environment.glb' : 'representative.glb';
const outputPrefix = full ? 'environment-' : '';
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'aquarium-viewer-'));
const server=process.argv.includes('--reuse-server') ? null :
  spawn(process.execPath,[path.join(here,'serve.mjs'),three,String(port)],{windowsHide:true,stdio:'pipe'});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let browser;
try {
  for (let i=0;i<80;i++) {
    if(server && server.exitCode!==null) throw Error('Viewer server exited '+server.exitCode);
    try { if((await fetch(origin)).ok) break; } catch {}
    await pause(125);
  }
  browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,
    '--no-first-run','--disable-default-apps','--disable-background-networking','about:blank'],
    {windowsHide:true,stdio:'pipe'});
  let portFile,stderr='';
  browser.stderr.on('data',s=>{stderr=(stderr+s).slice(-2000);});
  for(let i=0;i<160;i++) {
    try {portFile=await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8'); break;}catch{}
    if(browser.exitCode!==null) throw Error('Chrome startup: '+stderr);
    await pause(125);
  }
  assert(portFile,'Chrome debugging port unavailable: '+stderr);
  const local='http://127.0.0.1:'+portFile.trim().split(/\s/)[0];
  const version=await (await fetch(local+'/json/version')).json();
  const tabs=await (await fetch(local+'/json/list')).json();
  const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await once(ws,'open');
  let seq=0;
  const pending=new Map(),errors=[];
  ws.addEventListener('message',e=>{
    const packet=JSON.parse(e.data);
    if(packet.id && pending.has(packet.id)) {
      const [resolve,reject]=pending.get(packet.id); pending.delete(packet.id);
      if(packet.error) reject(Error(packet.error.message)); else resolve(packet.result);
    }
    if(packet.method==='Runtime.exceptionThrown' || (packet.method==='Runtime.consoleAPICalled' && packet.params.type==='error')) errors.push(packet.params);
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq; pending.set(id,[resolve,reject]); ws.send(JSON.stringify({id,method,params}));
  });
  const evaluate=async(expression)=>{
    const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails) throw Error(r.exceptionDetails.text);
    return r.result.value;
  };
  await call('Page.enable'); await call('Runtime.enable');
  const viewport=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await viewport(1280,800);
  await call('Page.navigate',{url:origin+(full ? '/?environment' : '')});
  async function loaded(){
    let last;
    for(let i=0;i<240;i++){
      last=await evaluate("window.aquariumReview?.() ?? document.querySelector('#status')?.textContent");
      if(last?.status==='Loaded') return last;
      if(String(last?.status || last).match(/failed|unavailable/i)) throw Error(JSON.stringify(last));
      await pause(250);
    }
    throw Error('Viewer timed out '+JSON.stringify(last));
  }
  const first=await loaded();
  let animatedDraws;
  if (full) {
    const ref=await (await fetch(origin+'/reference-camera.json')).json();
    const front=ref.cameras['Reference front'];
    assert(Math.abs(first.fov-front.fov)<1e-6);
    assert(Math.abs(first.aspect-front.aspect)<1e-6);
    assert(first.eye.every((v,i)=>Math.abs(v-front.position[i])<1e-6));
    const [w,x,y,z]=front.quaternion;
    assert(first.quaternion.every((v,i)=>Math.abs(v-[x,y,z,w][i])<1e-6));
    assert(Math.abs(first.canvas[0]/first.canvas[1]-front.aspect)<.015);
    for (const name of ['Moss frond surface','Carpet ground cover','Bank and sediment']) {
      const material=first.inventory.materials.find(m=>m.name.startsWith(name));
      assert(material?.normalMap && material?.colorMap, name+' is missing texture maps');
    }
    await pause(600);
    const animated=await evaluate('window.aquariumReview()');
    assert(animated.waterTime>first.waterTime);
    animatedDraws=animated.drawCount-first.drawCount;
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const still=(await evaluate('window.aquariumReview()')).waterTime;
    await pause(150);
    assert.equal((await evaluate('window.aquariumReview()')).waterTime,still);
    await call('Emulation.setEmulatedMedia',{features:[]});
  }
  const frameIntervals=full ? await evaluate(`new Promise(resolve => {
    const times=[];
    function tick(now) {
      times.push(now);
      document.querySelector('#front').click();
      if(times.length<61) requestAnimationFrame(tick);
      else resolve(times.slice(1).map((t,i)=>t-times[i]));
    }
    requestAnimationFrame(tick);
  })`) : undefined;
  assert.equal(first.inventory.revision,'185');
  if (full) {
    assert(first.inventory.meshInfo.length > 10);
    assert(first.triangles > 0 && first.triangles <= 1500000);
  } else {
    assert.equal(first.calls,5); assert.equal(first.triangles,14295);
  }
  for(const m of first.inventory.meshInfo) assert.equal(m.badTransforms+m.invalidNormals+m.invalidUVs+m.invalidPositions,0);
  for(const m of first.inventory.materials.filter(m=>m.alphaTest>0)){
    assert(m.alphaCoverage.belowCutoff>0 && m.alphaCoverage.belowCutoff<m.alphaCoverage.samplePixels);
  }
  const snap=await call('Page.captureScreenshot',{format:'png'});
  await fs.writeFile(path.join(here,outputPrefix+'browser-review.png'),Buffer.from(snap.data,'base64'));
  if (full) {
    const rect=await evaluate("document.querySelector('canvas').getBoundingClientRect().toJSON()");
    const clip={x:Math.round(rect.x), y:Math.round(rect.y),width:Math.floor(rect.width),
      height:Math.floor(rect.height),scale:1};
    const matched=await call('Page.captureScreenshot',{format:'png',clip});
    await fs.writeFile(path.join(here,'../review/parity-browser.png'),Buffer.from(matched.data,'base64'));
    await evaluate("document.querySelector('#oblique').click()");
    const oblique=await call('Page.captureScreenshot',{format:'png',clip});
    await fs.writeFile(path.join(here,'../review/runtime-oblique.png'),Buffer.from(oblique.data,'base64'));
  }
  await evaluate("document.querySelector('#front').click(); document.querySelector('#toggle').click()");
  const unloaded=await evaluate('window.aquariumReview()');
  assert.equal(unloaded.status,'Unloaded'); assert.equal(unloaded.memory.geometries,full ? 3 : 0); assert(unloaded.memory.textures<=1);
  await viewport(390,844);
  await evaluate("document.querySelector('#toggle').click()");
  const reload=await loaded(); assert.equal(reload.triangles,first.triangles);
  await evaluate("document.querySelector('#toggle').click()"); const secondUnload=await evaluate('window.aquariumReview()'); assert.deepEqual(secondUnload.memory,unloaded.memory); await evaluate("document.querySelector('#toggle').click()"); await loaded(); const overflow=await evaluate('document.documentElement.scrollWidth>innerWidth');
  assert.equal(overflow,false); assert.deepEqual(errors,[]);
  const mobile=await call('Page.captureScreenshot',{format:'png'});
  await fs.writeFile(path.join(here,outputPrefix+'mobile-review.png'),Buffer.from(mobile.data,'base64'));
  const hash=createHash('sha256').update(await fs.readFile(path.join(here,'../runtime',filename))).digest('hex');
  await fs.writeFile(path.join(here,outputPrefix+'browser-check.json'),JSON.stringify({
    browser:version.Browser,node:process.version,sha256:hash,first,frameIntervals,animatedDraws,unloaded,reloaded:{calls:reload.calls,triangles:reload.triangles,
    memory:reload.memory,viewport:reload.viewport,canvas:reload.canvas},overflow,errors},null,2));
  console.log(version.Browser,first.inventory.gpu,first.calls,first.triangles,unloaded.memory,hash);
  await call('Browser.close').catch(()=>{}); ws.close();
} finally {
  if(browser && browser.exitCode===null){browser.kill(); await Promise.race([once(browser,'exit').catch(()=>{}),pause(2000)]);}
  server?.kill();
  if (path.basename(profile).startsWith('aquarium-viewer-') && path.dirname(profile)===os.tmpdir()) {
    await fs.rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});
  }
}

