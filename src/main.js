import * as THREE from '../vendor/three.module.min.js';
import { buildWorld, STAGE_DEFS, makeGate, ROAD_W, SEG_LEN } from './world.js?v=41';
import { createCar, Vehicle, applyVehicleToModel } from './car.js?v=7';
import { loadCar } from './carmodel.js?v=1';
import { EffectComposer } from '../vendor/addons/post/EffectComposer.js';
import { RenderPass } from '../vendor/addons/post/RenderPass.js';
import { UnrealBloomPass } from '../vendor/addons/post/UnrealBloomPass.js';
import { OutputPass } from '../vendor/addons/post/OutputPass.js';
import { ShaderPass } from '../vendor/addons/post/ShaderPass.js';

/* ============================================================
   درايف كايرو — 3D city driving game
   ============================================================ */
const $ = (s)=>document.querySelector(s);
const $$ = (s)=>Array.from(document.querySelectorAll(s));
const clamp = (v,a,b)=>v<a?a:(v>b?b:v);
const lerp = (a,b,t)=>a+(b-a)*t;

/* ---------------- renderer ---------------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({canvas, antialias:false, powerPreference:'high-performance', alpha:false});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let DPR = Math.min(window.devicePixelRatio||1, 1.8);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, 0.3, 1400);

/* ---------------- sky + environment ---------------- */
function skyTexture(){
  const W=1024, H=512;
  const c = document.createElement('canvas'); c.width=W; c.height=H;
  const g = c.getContext('2d');
  const R=(a,b)=>a+Math.random()*(b-a);
  // deeper dusk gradient: near-black zenith, cold blue mid, hot band at the horizon
  const grad = g.createLinearGradient(0,0,0,H);
  grad.addColorStop(0.00,'#050a17');
  grad.addColorStop(0.16,'#0c1730');
  grad.addColorStop(0.32,'#1d3055');
  grad.addColorStop(0.46,'#3f5c85');
  grad.addColorStop(0.56,'#8a8fae');
  grad.addColorStop(0.63,'#e0a077');
  grad.addColorStop(0.69,'#ffb87e');
  grad.addColorStop(0.74,'#ffd9a8');
  grad.addColorStop(0.80,'#c98d63');
  grad.addColorStop(1.00,'#241a13');
  g.fillStyle=grad; g.fillRect(0,0,W,H);

  // stars: only in the clear upper sky, fading out towards the bright horizon
  for(let i=0;i<260;i++){
    const y=Math.pow(Math.random(),1.5)*H*0.36;
    const x=Math.random()*W;
    const a=(1-y/(H*0.40))*(0.18+Math.random()*0.62);
    const r=Math.random()<0.14?1.5:0.9;
    g.fillStyle='rgba(226,236,255,'+a.toFixed(3)+')';
    g.beginPath(); g.arc(x,y,r,0,7); g.fill();
  }

  // high cirrus: long thin streaks, cool and almost transparent
  for(let i=0;i<26;i++){
    const y=R(0.10,0.42)*H, x=Math.random()*W, w=R(140,360), h=R(6,16), rot=R(-0.10,0.10);
    const gr=g.createLinearGradient(x-w/2,y,x+w/2,y);
    gr.addColorStop(0,'rgba(176,196,226,0)');
    gr.addColorStop(0.5,'rgba(196,214,240,'+R(0.05,0.13).toFixed(3)+')');
    gr.addColorStop(1,'rgba(176,196,226,0)');
    g.save(); g.translate(x,y); g.rotate(rot); g.fillStyle=gr;
    g.beginPath(); g.ellipse(0,0,w/2,h,0,0,7); g.fill(); g.restore();
  }

  // the cloud deck: puffy clusters, warm underneath from the low sun, cool and dark on top
  const puff=(x,y,rx,ry,warm,a)=>{
    const gr=g.createRadialGradient(x,y+ry*0.45,ry*0.05,x,y,rx);
    gr.addColorStop(0, (warm?'rgba(255,203,158,':'rgba(150,163,192,')+a+')');
    gr.addColorStop(0.55,(warm?'rgba(238,168,124,':'rgba(104,118,150,')+(a*0.55).toFixed(3)+')');
    gr.addColorStop(1,'rgba(90,96,120,0)');
    g.fillStyle=gr; g.beginPath(); g.ellipse(x,y,rx,ry,0,0,7); g.fill();
  };
  for(let i=0;i<26;i++){
    const cx=Math.random()*W, cy=R(0.36,0.585)*H;
    const base=R(52,140), lift=Math.min(1,Math.max(0,(cy/H-0.34)/0.22));
    const n=3+Math.floor(Math.random()*4);
    for(let k=0;k<n;k++){
      const ox=R(-base*1.5,base*1.5), oy=R(-base*0.28,base*0.30);
      const rx=R(base*0.7,base*1.5), ry=rx*R(0.22,0.34);
      puff(cx+ox, cy+oy, rx, ry, lift>0.30, (0.13+lift*0.20).toFixed(3));
    }
  }
  // thin haze right on the horizon line so the city melts into the sky
  const hz=g.createLinearGradient(0,H*0.52,0,H*0.78);
  hz.addColorStop(0,'rgba(255,186,132,0)');
  hz.addColorStop(0.45,'rgba(255,196,146,0.26)');
  hz.addColorStop(0.75,'rgba(238,168,120,0.16)');
  hz.addColorStop(1,'rgba(214,150,110,0)');
  g.fillStyle=hz; g.fillRect(0,H*0.52,W,H*0.26);

  // sun glow, drawn last so it burns through the cloud deck
  const sunX=W*0.62, sunY=H*0.665;
  g.globalCompositeOperation='lighter';
  const sg=g.createRadialGradient(sunX,sunY,0,sunX,sunY,300);
  sg.addColorStop(0,'rgba(255,246,220,1)');
  sg.addColorStop(0.10,'rgba(255,226,170,0.85)');
  sg.addColorStop(0.35,'rgba(255,190,120,0.35)');
  sg.addColorStop(1,'rgba(255,170,90,0)');
  g.fillStyle=sg; g.beginPath(); g.arc(sunX,sunY,300,0,7); g.fill();
  g.globalCompositeOperation='source-over';

  const t=new THREE.CanvasTexture(c);
  t.mapping=THREE.EquirectangularReflectionMapping;
  t.colorSpace=THREE.SRGBColorSpace;
  return t;
}
const sky = skyTexture();
scene.background = sky;
scene.fog = new THREE.Fog(0x8a6d59, 90, 440);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envRT = pmrem.fromEquirectangular(sky);
scene.environment = envRT.texture;

/* ---------------- lights ---------------- */
const hemi = new THREE.HemisphereLight(0xffd2b0, 0x4a3524, 1.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffc089, 2.7);
sun.position.set(-120, 62, 150);
sun.castShadow = true;
sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 220;
sun.shadow.camera.left = -32; sun.shadow.camera.right = 32;
sun.shadow.camera.top = 32;   sun.shadow.camera.bottom = -32;
sun.shadow.bias = -0.0012;
sun.shadow.normalBias = 0.06;
scene.add(sun);
scene.add(sun.target);
const SUN_OFF = new THREE.Vector3(-62, 58, 78);   // same sun angle as before, box follows the car
const fill = new THREE.DirectionalLight(0x5f78c8, 0.35);
const ambient = new THREE.AmbientLight(0x44536a, 0.48);
scene.add(ambient);
fill.position.set(80, 40, -120);
scene.add(fill);

// low sun glow sitting down the main street, like the reference footage
{
  const c=document.createElement('canvas'); c.width=c.height=256;
  const g=c.getContext('2d');
  const gr=g.createRadialGradient(128,128,0,128,128,128);
  gr.addColorStop(0,'rgba(255,246,214,1)'); gr.addColorStop(.12,'rgba(255,214,150,.9)');
  gr.addColorStop(.38,'rgba(255,170,90,.42)'); gr.addColorStop(1,'rgba(255,140,60,0)');
  g.fillStyle=gr; g.fillRect(0,0,256,256);
  const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
  const sunSpr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, opacity:.45}));
  sunSpr.scale.set(300,300,1); sunSpr.position.set(-40,48,-700);
  scene.add(sunSpr);
}

/* ---------------- world ---------------- */
const world = buildWorld(scene);
let carModel = createCar({color:0xc21020});
scene.add(carModel.root);
const veh = new Vehicle();

/* soft contact shadow under the player's car so it sits on the asphalt instead of floating */
const carShadow = (()=>{
  const W=128, cv=document.createElement('canvas'); cv.width=cv.height=W;
  const g=cv.getContext('2d');
  const gr=g.createRadialGradient(W/2,W/2,W*0.06,W/2,W/2,W*0.5);
  gr.addColorStop(0,'rgba(255,255,255,0.80)'); gr.addColorStop(0.5,'rgba(255,255,255,0.42)');
  gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr; g.fillRect(0,0,W,W);
  const tex=new THREE.CanvasTexture(cv);
  const geo=new THREE.PlaneGeometry(1,1); geo.rotateX(-Math.PI/2);
  const mat=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.42,alphaMap:tex,depthWrite:false});
  const m=new THREE.Mesh(geo,mat);
  m.scale.set(2.7,1,5.8); m.position.y=0.02; m.renderOrder=1;
  return m;
})();
function attachCarShadow(m){
  if(!m || !m.root) return;
  if(m.root.getObjectByName('contactShadow')) return;
  carShadow.name='contactShadow';
  if(carShadow.parent) carShadow.parent.remove(carShadow);
  m.root.add(carShadow);
}
attachCarShadow(carModel);

/* ---------------- headlights that actually light the asphalt + brake lights ---------------- */
const carLights = (()=>{
  const grp=new THREE.Group(); grp.name='carLights';
  const W=64, cvv=document.createElement('canvas'); cvv.width=cvv.height=W;
  const gg=cvv.getContext('2d');
  const gr=gg.createRadialGradient(W/2,W/2,0,W/2,W/2,W/2);
  gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(.35,'rgba(255,255,255,.55)');
  gr.addColorStop(1,'rgba(255,255,255,0)');
  gg.fillStyle=gr; gg.fillRect(0,0,W,W);
  const tex=new THREE.CanvasTexture(cvv);
  for(const sx of [-0.56,0.56]){
    const sp=new THREE.SpotLight(0xfff1d4, 46, 58, 0.50, 0.72, 1.25);
    sp.position.set(sx,0.66,2.02); sp.castShadow=false;
    const tg=new THREE.Object3D(); tg.position.set(sx*2.1,-1.6,26);
    grp.add(tg); sp.target=tg; grp.add(sp);
    const hs=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,color:0xfff0cc,transparent:true,
      depthWrite:false, blending:THREE.AdditiveBlending, opacity:0.55}));
    hs.scale.set(0.55,0.40,1); hs.position.set(sx,0.645,2.28); grp.add(hs);
  }
  const brakeMats=[];
  for(const sx of [-0.62,0.62]){
    const bm=new THREE.SpriteMaterial({map:tex,color:0xff1d0e,transparent:true,
      depthWrite:false, blending:THREE.AdditiveBlending, opacity:0.24});
    const bs=new THREE.Sprite(bm); bs.scale.set(0.62,0.34,1); bs.position.set(sx,0.66,-2.18);
    grp.add(bs); brakeMats.push(bm);
  }
  return {grp, brakeMats};
})();
function attachCarLights(m){
  if(!m || !m.root) return;
  if(carLights.grp.parent) carLights.grp.parent.remove(carLights.grp);
  m.root.add(carLights.grp);
}
attachCarLights(carModel);
veh.pos.x = -ROAD_W*0.21;
// upgrade to the real glTF supercar as soon as it arrives (procedural car is the fallback)
loadCar('./vendor/models/car.glb?v=1').then(m=>{
  scene.remove(carModel.root);
  scene.add(m.root);
  carModel = m;
  attachCarShadow(carModel);
  attachCarLights(carModel);
  applyVehicleToModel(veh, carModel, 0);
}).catch(()=>{ /* keep the procedural car */ });

/* ---------------- gates ---------------- */
const gatePool=[];
for(let i=0;i<12;i++){ const g=makeGate(); g.visible=false; scene.add(g); gatePool.push(g); }
let gates=[];

/* ---------------- input ---------------- */
const input = {steer:0, throttle:0, brake:0, handbrake:false};
let forcedInput = null;   // test hook
const keys = {};
let touchSteer = 0, touchActive=false;
let gyroOn=false, gyroSteer=0, gyroZero=null;

addEventListener('keydown', e=>{
  keys[e.code]=true;
  if(e.code==='Space') e.preventDefault();
  if(e.code==='KeyC') cycleCamera();
  if(e.code==='KeyP'||e.code==='Escape') togglePause();
  if(e.code==='KeyM') toggleSound();
  if(e.code==='KeyH') honk();
});
addEventListener('keyup', e=>{ keys[e.code]=false; });

function readKeys(){
  let s=0, t=0, b=0, hb=false;
  if(keys['ArrowLeft']||keys['KeyA']) s-=1;
  if(keys['ArrowRight']||keys['KeyD']) s+=1;
  if(keys['ArrowUp']||keys['KeyW']) t+=1;
  if(keys['ArrowDown']||keys['KeyS']) b+=1;
  if(keys['Space']) hb=true;
  return {s,t,b,hb};
}

/* touch steering */
const heldDirs=new Set();
function refreshSteer(){
  touchSteer = heldDirs.has(1) && heldDirs.has(-1) ? 0 : (heldDirs.has(1) ? 1 : (heldDirs.has(-1) ? -1 : 0));
  touchActive = heldDirs.size>0;
}
for(const [sel,dir] of [['#btnLeft',-1],['#btnRight',1]]){
  const el=$(sel); if(!el) continue;
  const press=e=>{ e.preventDefault(); try{el.setPointerCapture(e.pointerId);}catch(_){}; el.classList.add('on'); heldDirs.add(dir); refreshSteer(); };
  const release=()=>{ el.classList.remove('on'); heldDirs.delete(dir); refreshSteer(); };
  el.addEventListener('pointerdown', press);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('contextmenu', e=>e.preventDefault());
}

function pedal(el, on, off){
  el.addEventListener('pointerdown', e=>{
    e.preventDefault();
    // keep the pedal held even if the thumb slides a little off the button
    try{ el.setPointerCapture(e.pointerId); }catch(_){}
    el.classList.add('on'); on();
  });
  const end=()=>{ el.classList.remove('on'); off(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
}
let padGas=false, padBrake=false, padHb=false;
pedal($('#pedGas'), ()=>padGas=true, ()=>padGas=false);
pedal($('#pedBrake'), ()=>padBrake=true, ()=>padBrake=false);
pedal($('#pedHb'), ()=>padHb=true, ()=>padHb=false);
{
  const hornEl = document.getElementById('pedHorn');
  if(hornEl){
    hornEl.addEventListener('pointerdown', e=>{ e.preventDefault(); hornEl.classList.add('on'); honk(); });
    const off = ()=>hornEl.classList.remove('on');
    hornEl.addEventListener('pointerup', off);
    hornEl.addEventListener('pointercancel', off);
    hornEl.addEventListener('pointerleave', off);
  }
  const snd = document.getElementById('btnSound');
  if(snd) snd.addEventListener('click', toggleSound);
}

/* gyroscope */
function onOrient(e){
  if(e.gamma===null) return;
  if(gyroZero===null) gyroZero = e.gamma;
  gyroSteer = clamp((e.gamma-gyroZero)/22, -1, 1);
}
async function toggleGyro(){
  const btn=$('#btnGyro');
  if(gyroOn){ gyroOn=false; removeEventListener('deviceorientation', onOrient); btn.classList.remove('on'); toast('الجيروسكوب اتقفل'); return; }
  try{
    if(typeof DeviceOrientationEvent!=='undefined' && DeviceOrientationEvent.requestPermission){
      const r = await DeviceOrientationEvent.requestPermission();
      if(r!=='granted'){ toast('مش مسموح بالجيروسكوب'); return; }
    }
    gyroZero=null; addEventListener('deviceorientation', onOrient);
    gyroOn=true; btn.classList.add('on'); toast('الجيروسكوب شغال — لف الموبايل');
  }catch(err){ toast('الجيروسكوب مش متاح'); }
}
$('#btnGyro').addEventListener('click', toggleGyro);

/* ---------------- camera modes ---------------- */
let camMode = 0;
const CAM_MODES = [
  {name:'مطاردة', dist:7.4, height:3.0, look:2.6, fov:62},
  {name:'قريبة',  dist:4.9, height:1.95, look:3.2, fov:68},
  {name:'عالية',  dist:9.5, height:6.4,  look:1.4, fov:58},
  {name:'سينمائية', dist:4.2, height:0.95, look:2.4, fov:74},
];
function cycleCamera(){ camMode=(camMode+1)%CAM_MODES.length; toast('كاميرا: '+CAM_MODES[camMode].name); }
$('#btnCam').addEventListener('click', cycleCamera);

let slowT = 0, slowAnchorX = 0, slowAnchorZ = 0;
function laneSpotAt(i){
  const n = world.nodes[Math.max(0, Math.min(world.nodes.length-1, i))];
  const R = ROAD_W*0.21;
  return { x: n.x - Math.cos(n.h)*R, z: n.z + Math.sin(n.h)*R, h: n.h };
}
function clearOfTraffic(x, z){
  const tp = world.trafficPositions || [];
  for(let i=0;i<tp.length;i++){
    const t = tp[i]; if(!t) continue;
    if(Math.hypot(t.x-x, t.z-z) < 9) return false;
  }
  return true;
}
function recoverCar(){
  const base = world.nearestIndex(veh.pos.x, veh.pos.z);
  let spot = laneSpotAt(base);
  // never drop the car on top of another car: walk up and down the road until a gap is found
  if(!clearOfTraffic(spot.x, spot.z)){
    let found = null;
    for(let step=1; step<=12 && !found; step++){
      for(const dir of [1,-1]){
        const c = laneSpotAt(base + dir*step);
        if(clearOfTraffic(c.x, c.z)){ found = c; break; }
      }
    }
    spot = found || laneSpotAt(base + 14);
  }
  const x = spot.x, z = spot.z, p = { h: spot.h };
  veh.reset(x, z, p.h);
  veh.vLong = 0; veh.vLat = 0; veh.steer = 0; veh.collided = false;
  camPos.set(x - Math.sin(p.h)*8, 3.4, z - Math.cos(p.h)*8);
  camLook.set(x + Math.sin(p.h)*6, 1.1, z + Math.cos(p.h)*6);
  slowT = 0;
}
$('#btnReset').addEventListener('click', ()=>{ recoverCar(); toast('العربية رجعت للطريق'); });

/* ---------------- audio (engine) ---------------- */
let actx=null, engGain=null, osc1=null, osc2=null, soundOn=true;
let tyreOsc=null, tyreGain=null, windSrc=null, windGain=null;
function initAudio(){
  if(actx) return;
  try{
    actx = new (window.AudioContext||window.webkitAudioContext)();
    engGain = actx.createGain(); engGain.gain.value = 0.0; engGain.connect(actx.destination);
    const filt = actx.createBiquadFilter(); filt.type='lowpass'; filt.frequency.value=900; filt.connect(engGain);
    osc1 = actx.createOscillator(); osc1.type='sawtooth'; osc1.frequency.value=60; osc1.connect(filt);
    osc2 = actx.createOscillator(); osc2.type='square'; osc2.frequency.value=90;
    const g2 = actx.createGain(); g2.gain.value=0.25; osc2.connect(g2); g2.connect(filt);
    osc1.start(); osc2.start();
    // tyre squeal
    tyreOsc = actx.createOscillator(); tyreOsc.type='sawtooth'; tyreOsc.frequency.value=1450;
    const tf = actx.createBiquadFilter(); tf.type='bandpass'; tf.frequency.value=1600; tf.Q.value=7;
    tyreGain = actx.createGain(); tyreGain.gain.value=0;
    tyreOsc.connect(tf); tf.connect(tyreGain); tyreGain.connect(actx.destination); tyreOsc.start();
    // wind rush
    const n = actx.sampleRate*2, buf = actx.createBuffer(1, n, actx.sampleRate), ch = buf.getChannelData(0);
    for(let i=0;i<n;i++) ch[i] = Math.random()*2-1;
    windSrc = actx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
    const wf = actx.createBiquadFilter(); wf.type='lowpass'; wf.frequency.value=760;
    windGain = actx.createGain(); windGain.gain.value=0;
    windSrc.connect(wf); wf.connect(windGain); windGain.connect(actx.destination); windSrc.start();
  }catch(e){ actx=null; }
}
function toggleSound(){
  soundOn = !soundOn;
  if(engGain) engGain.gain.value = 0;
  if(tyreGain) tyreGain.gain.value = 0;
  if(windGain) windGain.gain.value = 0;
  const b = document.getElementById('btnSound');
  if(b){ b.classList.toggle('off', !soundOn); b.setAttribute('aria-label', soundOn?'الصوت شغال':'الصوت مقفول'); }
  toast(soundOn?'الصوت شغال':'الصوت مقفول');
}
function honk(){
  if(!actx || !soundOn) return;
  const t = actx.currentTime;
  for(const f of [415, 523]){
    const o = actx.createOscillator(), g = actx.createGain();
    o.type='square'; o.frequency.value=f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t+0.42);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t+0.46);
  }
}
function updateAudio(){
  if(!actx || !soundOn) return;
  const s = Math.abs(veh.vLong);
  const f = 48 + s*5.2 + (input.throttle>0?18:0);
  osc1.frequency.setTargetAtTime(f, actx.currentTime, 0.08);
  osc2.frequency.setTargetAtTime(f*1.51, actx.currentTime, 0.08);
  const vol = running ? clamp(0.020 + s*0.0010 + input.throttle*0.013, 0, 0.050) : 0;
  engGain.gain.setTargetAtTime(vol, actx.currentTime, 0.12);
  const kmh = Math.abs(veh.speedKmh);
  const slip = Math.abs(veh.vLat)*1.4 + (input.handbrake && kmh>15 ? 2.6 : 0);
  if(tyreGain) tyreGain.gain.setTargetAtTime(soundOn ? clamp(slip*0.012, 0, 0.05) : 0, actx.currentTime, 0.07);
  if(windGain) windGain.gain.setTargetAtTime(soundOn ? clamp(kmh/1400, 0, 0.04) : 0, actx.currentTime, 0.25);
}

/* ---------------- motion blur overlay ---------------- */
const fx = document.createElement('canvas');
fx.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;opacity:0;transition:opacity .12s linear;mix-blend-mode:screen';
document.body.appendChild(fx);
function drawFx(){
  const w = fx.width = Math.min(innerWidth,900), h = fx.height = Math.min(innerHeight,1600);
  const g = fx.getContext('2d');
  g.clearRect(0,0,w,h);
  const cx=w/2, cy=h*0.52;
  for(let i=0;i<90;i++){
    const a = Math.random()*Math.PI*2;
    const r0 = Math.max(w,h)*(0.22+Math.random()*0.25);
    const len = Math.max(w,h)*(0.10+Math.random()*0.30);
    const x0=cx+Math.cos(a)*r0, y0=cy+Math.sin(a)*r0*0.8;
    const x1=cx+Math.cos(a)*(r0+len), y1=cy+Math.sin(a)*(r0+len)*0.8;
    const grad=g.createLinearGradient(x0,y0,x1,y1);
    grad.addColorStop(0,'rgba(255,255,255,0)');
    grad.addColorStop(0.5,'rgba(255,255,255,'+(0.05+Math.random()*0.10)+')');
    grad.addColorStop(1,'rgba(255,255,255,0)');
    g.strokeStyle=grad; g.lineWidth=1+Math.random()*2.2;
    g.beginPath(); g.moveTo(x0,y0); g.lineTo(x1,y1); g.stroke();
  }
}

/* ---------------- UI helpers ---------------- */
const screens = ['menu','stages','help','best','result','pause'];
function show(id){
  for(const s of screens) $('#'+s).classList.toggle('hidden', s!==id);
  $('#hud').classList.toggle('hidden', !(id===null||id==='hud'));
}
let toastTimer=null;
function toast(msg, ms=1600){
  const t=$('#toast'); t.textContent=msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'), ms);
}

/* ---------------- game state ---------------- */
const LS_BEST = 'cairo_drive_best_v1';
const LS_TOP  = 'cairo_drive_top_v1';
let bests = JSON.parse(localStorage.getItem(LS_BEST)||'{}');
let topSpeed = Number(localStorage.getItem(LS_TOP)||0);

let mode='menu';          // menu | race | free
let running=false;        // timer running
let paused=false;
let stageIndex=0;
let activeGate=0;
let raceTime=0, countdown=0, runTopSpeed=0, distance=0;

function fmt(t){
  if(!isFinite(t)) return '—';
  const m=Math.floor(t/60), s=t-m*60;
  return m+':'+(s<10?'0':'')+s.toFixed(2);
}

/* stage list UI */
function buildStageList(){
  const wrap=$('#stageList'); wrap.innerHTML='';
  STAGE_DEFS.forEach((st,i)=>{
    const b=document.createElement('div'); b.className='stage';
    const best = bests[st.id];
    b.innerHTML = `<div class="n">${st.id}</div>
      <div class="t"><b>${st.name}</b><span>${st.desc}</span></div>
      <div class="best">${best?fmt(best):'—'}</div>`;
    b.addEventListener('click', ()=>startRace(i));
    wrap.appendChild(b);
  });
}
function buildBestList(){
  const w=$('#bestList'); w.innerHTML='';
  STAGE_DEFS.forEach(st=>{
    const best=bests[st.id];
    w.insertAdjacentHTML('beforeend', `<div class="kv"><span>${st.id}. ${st.name}</span><b>${best?fmt(best):'لسه'}</b></div>`);
  });
  w.insertAdjacentHTML('beforeend', `<div class="kv"><span>أعلى سرعة (سواقة حرة)</span><b>${topSpeed?Math.round(topSpeed)+' كم/س':'—'}</b></div>`);
}
$('#resetBest').addEventListener('click', ()=>{
  bests={}; topSpeed=0; localStorage.removeItem(LS_BEST); localStorage.removeItem(LS_TOP);
  buildBestList(); buildStageList(); toast('الأرقام اتمسحت');
});

/* ---------------- landscape ---------------- */
async function tryLandscape(){
  try{
    if(screen.orientation && screen.orientation.lock){
      if(!document.fullscreenElement && document.documentElement.requestFullscreen){
        await document.documentElement.requestFullscreen().catch(()=>{});
      }
      await screen.orientation.lock('landscape').catch(()=>{});
    }
  }catch(e){}
  syncRotateGate();
}
let rotPaused = false;
function syncRotateGate(){
  const portrait = innerHeight > innerWidth;
  const el = $('#rotate');
  if(!el) return;
  el.classList.toggle('show', portrait);
  if(portrait && !rotPaused){ rotPaused = true; paused = true; }
  else if(!portrait && rotPaused){ rotPaused = false; paused = false; }
}
addEventListener('resize', syncRotateGate);
addEventListener('orientationchange', ()=>setTimeout(syncRotateGate, 120));
$('#rotateOk').addEventListener('click', ()=>{ $('#rotate').classList.remove('show'); if(rotPaused){ rotPaused=false; paused=false; } });

/* ---------------- start / stop ---------------- */
function placeCarForStage(i){
  const sp = laneSpawn();
  veh.reset(sp.x, sp.z, sp.h);
  veh.vLong=0; veh.vLat=0;
}
function setupGates(i){
  const st = STAGE_DEFS[i];
  gatePool.forEach(g=>g.visible=false);
  gates = [];
  const base = world.nearestIndex(veh.pos.x, veh.pos.z) + 2;
  world.ensureNodes(base + 4*st.gates + 6);
  for(let k=0;k<st.gates;k++){
    const g = gatePool[k]; if(!g) break;
    const node = world.nodes[base + 4*(k+1)];
    g.position.set(node.x, 0, node.z);
    g.rotation.y = node.h;
    g.visible = true;
    paintGate(g, k===0 ? 'next' : 'idle');
    gates.push(g);
  }
  activeGate = 0;
}
function startRace(i){
  initAudio();
  tryLandscape();
  stageIndex=i; mode='race'; paused=false; running=false;
  raceTime=0; runTopSpeed=0; distance=0; countdown=3.2;
  placeCarForStage(i);
  world.update(veh.pos);
  setupGates(i);
  show(null); $('#touch').classList.remove('hidden');
  $('#hudBest').textContent = bests[STAGE_DEFS[i].id] ? fmt(bests[STAGE_DEFS[i].id]) : '—';
  $('#cpInfo').textContent = `بوابة 1 من ${gates.length}`;
  $('#hintText').textContent='وصل للبوابات الزرقاء بالترتيب';
  buildMinimapStatic();
  syncRotateGate();
}

/* spawn the car in the right-hand lane, not on the centre line */
function laneSpawn(){
  const sp = world.spawn();
  const R = ROAD_W*0.21;
  return { x: sp.x - Math.cos(sp.h)*R, z: sp.z + Math.sin(sp.h)*R, h: sp.h };
}

function startFree(){
  initAudio();
  tryLandscape();
  mode='free'; paused=false; running=true; raceTime=0; runTopSpeed=0; distance=0;
  gatePool.forEach(g=>g.visible=false);
  gates=[];
  const sp = laneSpawn(); veh.reset(sp.x, sp.z, sp.h);
  show(null); $('#touch').classList.remove('hidden');
  $('#hudBest').textContent = topSpeed? Math.round(topSpeed)+' كم/س':'—';
  $('#cpInfo').textContent='سواقة حرة — اعمل اللي انت عايزه';
  $('#hintText').textContent='سواقة حرة — من غير وقت';
  buildMinimapStatic();
  syncRotateGate();
}
function endRace(finished){
  running=false;
  $('#countdown').classList.remove('show');
  if(mode==='race'){
    const st=STAGE_DEFS[stageIndex];
    const best=bests[st.id];
    const isNew = finished && (!best || raceTime<best);
    if(isNew){ bests[st.id]=raceTime; localStorage.setItem(LS_BEST, JSON.stringify(bests)); }
    $('#resTitle').textContent = finished?'خلصت! 🏁':'وقفت';
    $('#resTime').textContent = fmt(raceTime);
    $('#resBest').textContent = fmt(bests[st.id]);
    $('#resSpeed').textContent = Math.round(runTopSpeed)+' كم/س';
    $('#resNew').classList.toggle('hidden', !isNew);
    $('#resNext').style.display = (stageIndex<STAGE_DEFS.length-1)?'':'none';
    buildStageList();
    show('result');
  }
  $('#touch').classList.add('hidden');
}
function goMenu(){
  $('#countdown').classList.remove('show');
  mode='menu'; paused=false; running=false;
  gatePool.forEach(g=>g.visible=false);
  $('#touch').classList.add('hidden');
  buildStageList(); buildBestList();
  show('menu');
  const sp=laneSpawn(); veh.reset(sp.x,sp.z,sp.h);
  camMode=0;
}
function togglePause(){
  if(mode==='menu'||!$('#result').classList.contains('hidden')) return;
  paused=!paused;
  if(paused){ show('pause'); $('#touch').classList.add('hidden'); }
  else { show(null); $('#touch').classList.remove('hidden'); }
}

/* menu wiring */
$$('[data-go]').forEach(b=>b.addEventListener('click', ()=>{
  const go=b.dataset.go;
  if(go==='menu') goMenu();
  else if(go==='race'){ buildStageList(); show('stages'); }
  else if(go==='free'){ startFree(); }
  else if(go==='help') show('help');
  else if(go==='best'){ buildBestList(); show('best'); }
}));
$('#pauseResume').addEventListener('click', ()=>togglePause());
$('#pauseRestart').addEventListener('click', ()=>{ if(mode==='race') startRace(stageIndex); else startFree(); });
$('#btnPause').addEventListener('click', ()=>togglePause());
$('#resRetry').addEventListener('click', ()=>startRace(stageIndex));
$('#resNext').addEventListener('click', ()=>startRace(Math.min(stageIndex+1, STAGE_DEFS.length-1)));

/* ---------------- gate colours ---------------- */
const C_IDLE=new THREE.Color(0x39435c), C_NEXT=new THREE.Color(0x3f7bff), C_DONE=new THREE.Color(0x2fbf6a);
function paintGate(g,state){
  const m=g.userData.mat, b=g.userData.beam;
  if(state==='next'){ m.color.setHex(0x0a1a3a); m.emissive.copy(C_NEXT); m.emissiveIntensity=2.2; b.color.setHex(0x66aaff); b.opacity=0.22; }
  else if(state==='done'){ m.color.setHex(0x0a2a18); m.emissive.copy(C_DONE); m.emissiveIntensity=1.1; b.color.setHex(0x55ff99); b.opacity=0.10; }
  else { m.color.setHex(0x0b1020); m.emissive.copy(C_IDLE); m.emissiveIntensity=0.5; b.color.setHex(0x8899bb); b.opacity=0.05; }
}

/* ---------------- minimap (radar) ---------------- */
const mini=$('#mini'), mctx=mini.getContext('2d');
function buildMinimapStatic(){}
function roundRect(g,x,y,w,h,r){
  g.beginPath();
  g.moveTo(x+r,y); g.lineTo(x+w-r,y); g.quadraticCurveTo(x+w,y,x+w,y+r);
  g.lineTo(x+w,y+h-r); g.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  g.lineTo(x+r,y+h); g.quadraticCurveTo(x,y+h,x,y+h-r);
  g.lineTo(x,y+r); g.quadraticCurveTo(x,y,x+r,y); g.closePath();
}
function drawMinimap(){
  const size=mini.width, cx=size/2, cy=size*0.74;
  mctx.clearRect(0,0,size,size);

  // panel
  roundRect(mctx,1.5,1.5,size-3,size-3,size*0.14);
  const bg=mctx.createLinearGradient(0,0,0,size);
  bg.addColorStop(0,'rgba(14,22,38,0.82)'); bg.addColorStop(1,'rgba(6,10,20,0.90)');
  mctx.fillStyle=bg; mctx.fill();
  mctx.strokeStyle='rgba(150,190,255,0.35)'; mctx.lineWidth=Math.max(1.5,size*0.012); mctx.stroke();
  mctx.save(); roundRect(mctx,1.5,1.5,size-3,size-3,size*0.14); mctx.clip();

  const idx=world.nearestIndex(veh.pos.x,veh.pos.z);
  const yaw=veh.yaw, rx=Math.cos(yaw), rz=-Math.sin(yaw), fx=Math.sin(yaw), fz=Math.cos(yaw);
  const scale=size/(SEG_LEN*9);
  const toMap=(x,z)=>{
    const dx=x-veh.pos.x, dz=z-veh.pos.z;
    return [cx + (dx*rx+dz*rz)*scale, cy - (dx*fx+dz*fz)*scale];
  };

  // road
  const pts=[];
  for(let j=Math.max(0,idx-3); j<Math.min(world.nodes.length, idx+11); j++){
    const n=world.nodes[j];
    pts.push(toMap(n.x,n.z));
  }
  if(pts.length>1){
    mctx.lineJoin='round'; mctx.lineCap='round';
    mctx.strokeStyle='rgba(12,18,30,0.9)'; mctx.lineWidth=size*0.20;
    mctx.beginPath(); mctx.moveTo(pts[0][0],pts[0][1]); for(const p of pts) mctx.lineTo(p[0],p[1]); mctx.stroke();
    mctx.strokeStyle='rgba(168,190,225,0.92)'; mctx.lineWidth=size*0.135;
    mctx.beginPath(); mctx.moveTo(pts[0][0],pts[0][1]); for(const p of pts) mctx.lineTo(p[0],p[1]); mctx.stroke();
    mctx.strokeStyle='rgba(255,255,255,0.45)'; mctx.lineWidth=Math.max(1.5,size*0.014);
    mctx.setLineDash([size*0.05, size*0.05]);
    mctx.beginPath(); mctx.moveTo(pts[0][0],pts[0][1]); for(const p of pts) mctx.lineTo(p[0],p[1]); mctx.stroke();
    mctx.setLineDash([]);
  }

  // gates: the next one is a big diamond, and it is pinned to the rim when off-map
  if(mode==='race' && gates.length){
    for(let k=activeGate;k<gates.length;k++){
      const g=gates[k];
      let [px,py]=toMap(g.position.x, g.position.z);
      const next = k===activeGate;
      const m=size*0.085;
      let off = px<m||px>size-m||py<m||py>size-m;
      if(off){
        if(!next) continue;
        const ang=Math.atan2(py-cy, px-cx);
        const rr=size*0.5-m*1.2;
        px=cx+Math.cos(ang)*rr; py=cy+Math.sin(ang)*rr;
      }
      mctx.save(); mctx.translate(px,py);
      if(next){
        mctx.rotate(Math.PI/4);
        mctx.fillStyle='#ffc23d'; mctx.strokeStyle='#3a2a06'; mctx.lineWidth=Math.max(2,size*0.014);
        mctx.beginPath(); mctx.rect(-m*0.62,-m*0.62,m*1.24,m*1.24); mctx.fill(); mctx.stroke();
      } else {
        mctx.fillStyle='rgba(150,205,255,0.75)';
        mctx.beginPath(); mctx.arc(0,0,m*0.30,0,7); mctx.fill();
      }
      mctx.restore();
    }
  }

  // the player: a clear arrow, always pointing up (the map turns with the car)
  mctx.save(); mctx.translate(cx,cy);
  mctx.beginPath(); mctx.moveTo(0,-size*0.10); mctx.lineTo(size*0.075,size*0.075);
  mctx.lineTo(0,size*0.042); mctx.lineTo(-size*0.075,size*0.075); mctx.closePath();
  mctx.fillStyle='#ff4a3d'; mctx.fill();
  mctx.strokeStyle='#ffffff'; mctx.lineWidth=Math.max(2,size*0.016); mctx.stroke();
  mctx.restore();
  mctx.restore();
}

/* ---------------- camera ---------------- */
let shakeT = 0;                 // camera shake after a hit
let crashCool = 0;              // so one bump is one sound
const camPos = new THREE.Vector3(0,6,-14);
const camLook = new THREE.Vector3();
function updateCamera(dt){
  const cfg = CAM_MODES[camMode];
  const fwd = new THREE.Vector3(Math.sin(veh.yaw),0,Math.cos(veh.yaw));
  const speedT = clamp(Math.abs(veh.vLong)/55,0,1);
  const back = cfg.dist - speedT*1.1;
  const target = new THREE.Vector3(
    veh.pos.x - fwd.x*back,
    cfg.height + speedT*0.35,
    veh.pos.z - fwd.z*back
  );
  // lift the camera when traffic is right on top of it, so a truck cannot fill half the screen
  let lift=0;
  const tpAll=world.trafficPositions;
  if(tpAll){
    for(let i=0;i<tpAll.length;i++){
      const t=tpAll[i]; if(!t) continue;
      const d=Math.hypot(target.x-t.x, target.z-t.z);
      if(d<5.0) lift=Math.max(lift,(5.0-d)*0.62);
    }
  }
  target.y += lift;
  // slight sideways offset from drift for drama
  const right = new THREE.Vector3(Math.cos(veh.yaw),0,-Math.sin(veh.yaw));
  target.addScaledVector(right, -veh.vLat*0.05);
  const k = 1-Math.exp(-dt*(6.5 - speedT*2));
  camPos.lerp(target, k);
  camera.position.copy(camPos);
  const fovKick = clamp((Math.abs(veh.speedKmh)-35)/150, 0, 1)*11;
  if(Math.abs(camera.fov - (cfg.fov+fovKick)) > 0.05){
    camera.fov = lerp(camera.fov, cfg.fov+fovKick, 1-Math.exp(-dt*3));
    camera.updateProjectionMatrix();
  }
  const lookAt = new THREE.Vector3(
    veh.pos.x + fwd.x*cfg.look*2.2,
    cfg.height*0.42,
    veh.pos.z + fwd.z*cfg.look*2.2
  );
  camLook.lerp(lookAt, 1-Math.exp(-dt*8));
  if(shakeT>0){
    const a = shakeT*shakeT*0.55;
    camera.position.x += (Math.random()-0.5)*a;
    camera.position.y += (Math.random()-0.5)*a*0.8;
    camera.position.z += (Math.random()-0.5)*a;
    camLook.x += (Math.random()-0.5)*a*0.5;
    camLook.y += (Math.random()-0.5)*a*0.4;
  }
  camera.lookAt(camLook);
  camera.fov = lerp(camera.fov, cfg.fov + speedT*13, 1-Math.exp(-dt*4));
  camera.updateProjectionMatrix();
}

/* ---------------- bloom (post) ---------------- */
// the night city is all emissive windows and lamps; a light bloom is what makes them read as light
let composer=null, bloomPass=null, gradePass=null;
{
  composer=new EffectComposer(renderer);
  composer.setPixelRatio(DPR);
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass=new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.14, 0.40, 1.08);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  // colour grade: lens vignette, faint film grain, warm highlight rolloff, edge chromatic aberration
  gradePass=new ShaderPass({
    uniforms:{ tDiffuse:{value:null}, uTime:{value:0} },
    vertexShader:'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:[
      'uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;',
      'float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
      'void main(){',
      '  vec2 d=vUv-0.5; float r2=dot(d,d);',
      '  float ab=0.0016*r2;',
      '  vec3 col;',
      '  col.r=texture2D(tDiffuse,vUv+d*ab).r;',
      '  col.g=texture2D(tDiffuse,vUv).g;',
      '  col.b=texture2D(tDiffuse,vUv-d*ab).b;',
      '  float vig=1.0-0.62*pow(r2*1.55,1.35);',
      '  col*=clamp(vig,0.0,1.0);',
      '  float lum=dot(col,vec3(0.299,0.587,0.114));',
      '  col*=mix(vec3(1.0),vec3(1.06,1.01,0.94),smoothstep(0.45,1.0,lum));',
      '  float g=hash(vUv*vec2(1920.0,1080.0)+fract(uTime)*97.0);',
      '  col+=(g-0.5)*0.030;',
      '  gl_FragColor=vec4(col,1.0);',
      '}'
    ].join('\n')
  });
  gradePass.renderToScreen=true;
}
const renderScene = ()=>composer.render();

/* ---------------- main loop ---------------- */
let last=performance.now(), acc=0, frames=0, fpsTimer=0;
let adaptive=0;

function frame(now){
  requestAnimationFrame(frame);
  let dt=(now-last)/1000; last=now;
  dt=Math.min(dt,0.05);

  // fps adaptation
  frames++; fpsTimer+=dt;
  if(fpsTimer>1.2){
    const fps=frames/fpsTimer; frames=0; fpsTimer=0;
    if(fps<26 && DPR>1.0){ DPR=Math.max(1.0, DPR-0.25); renderer.setPixelRatio(DPR); if(composer) composer.setPixelRatio(DPR); adaptive++; }
    else if(fps<25 && sun.shadow.mapSize.x>512){
      sun.shadow.mapSize.set(512,512);
      if(sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map=null; }
      adaptive++;
    }

    else if(fps>55 && DPR<Math.min(window.devicePixelRatio||1,1.8)){ DPR=Math.min(Math.min(window.devicePixelRatio||1,1.8), DPR+0.25); renderer.setPixelRatio(DPR); if(composer) composer.setPixelRatio(DPR); }
  }

  if(paused || rotPaused){ renderScene(); return; }

  // ---------- input ----------
  const k = readKeys();
  let steer = k.s;
  if(touchActive) steer = touchSteer;
  else if(gyroOn) steer = gyroSteer;
  /* steer is fed to the bicycle model as +right: yaw grows toward +X, which is the
     player's LEFT when the chase camera looks along the car's forward vector, so the
     raw control value (right button/key = +1) is negated here. */
  input.steer = clamp(-steer, -1, 1);
  input.throttle = clamp(Math.max(k.t, padGas?1:0),0,1);
  input.brake = clamp(Math.max(k.b, padBrake?1:0),0,1);
  input.handbrake = k.hb || padHb;
  if(forcedInput) Object.assign(input, forcedInput);

  const active = (mode==='race'||mode==='free');

  // ---------- countdown ----------
  if(mode==='race' && !running && countdown>0){
    countdown-=dt;
    const cd=$('#countdown');
    const n=Math.ceil(countdown);
    cd.classList.add('show');
    cd.textContent = countdown>0.6 ? String(Math.max(1,n)) : 'يلا!';
    $('#cpInfo').textContent = 'استعد…';
    if(countdown<=0){ running=true; cd.classList.remove('show'); $('#cpInfo').textContent = `بوابة 1 من ${gates.length}`; }
    input.throttle=0; input.brake=0;
  }

  if(shakeT>0) shakeT = Math.max(0, shakeT - dt*2.2);
  if(crashCool>0) crashCool = Math.max(0, crashCool - dt);

  // ---------- physics ----------
  if(active){
    const sub = dt>0.024?2:1;
    for(let i=0;i<sub;i++) veh.update(dt/sub, input, world.colliders, 0);
    /* hard barrier: the car stays on the asphalt, so it can never climb a kerb and
       get wedged between buildings */
    const pr = world.projectToRoad(veh.pos.x, veh.pos.z);
    const LIMIT = ROAD_W*0.5 - 1.15;
    if(pr && pr.d > LIMIT){
      const dx = veh.pos.x - pr.x, dz = veh.pos.z - pr.z;
      const d = Math.hypot(dx, dz) || 1;
      const nx = pr.x + dx/d*LIMIT, nz = pr.z + dz/d*LIMIT;
      /* only nudge: a correction bigger than this means the projection is bogus, and
         snapping the car there would look like a teleport */
      const push = Math.hypot(nx - veh.pos.x, nz - veh.pos.z);
      if(push < 6){
        veh.pos.x = nx; veh.pos.z = nz;
        veh.vLong *= 0.90; veh.vLat *= 0.45;
      } else {
        veh.vLong *= 0.94;
      }
    }
    // ---- bump into traffic ----
    const tp = world.trafficPositions;
    if(tp){
      for(let i=0;i<tp.length;i++){
        const t=tp[i]; if(!t) continue;
        const dx=veh.pos.x-t.x, dz=veh.pos.z-t.z;
        const d2=dx*dx+dz*dz;
        if(d2 < 6.8){                       // ~2.6 m contact distance
          const d=Math.sqrt(d2)||0.001, pen=2.6-d;
          const closing = Math.abs(veh.vLong) + Math.abs(veh.vLat);
          veh.pos.x += (dx/d)*pen; veh.pos.z += (dz/d)*pen;
          veh.vLong *= 0.42; veh.vLat *= 0.5; veh.collided = true;
          if(crashCool<=0 && closing>1.2){
            shakeT = Math.min(0.85, 0.35 + closing*0.02);
            crashCool = 0.45;
            crashSound(Math.min(1, closing/18));
            window.__lastCrash = { t: performance.now(), power: +closing.toFixed(2), shake: +shakeT.toFixed(3) };
          }
        }
      }
    }
    applyVehicleToModel(veh, carModel, dt);
    const brakeOn=Math.max(input.brake, input.handbrake?1:0);
    for(const bm of carLights.brakeMats) bm.opacity=0.20+brakeOn*0.78;
    if(running){
      if(mode==='race') raceTime+=dt;
      runTopSpeed = Math.max(runTopSpeed, veh.speedKmh);
      distance += Math.abs(veh.vLong)*dt;
      if(mode==='free' && veh.speedKmh>topSpeed+1){ topSpeed=veh.speedKmh; localStorage.setItem(LS_TOP, String(topSpeed)); }
    }
    // ---------- checkpoints ----------
    if(mode==='race' && running && gates.length){
      const g=gates[activeGate];
      if(g){
        const dx=veh.pos.x-g.position.x, dz=veh.pos.z-g.position.z;
        if(dx*dx+dz*dz < 11*11){
          paintGate(g,'done');
          activeGate++;
          if(activeGate>=gates.length){ endRace(true); }
          else { paintGate(gates[activeGate],'next');
            $('#cpInfo').textContent = `بوابة ${activeGate+1} من ${gates.length}`;
            beep(880); toast('بوابة عدت! ⏱', 1400); }
        }
      }
    }
    if(veh.collided) { /* shake */ camPos.y += 0.0; }
  }

  // keep the shadow box centred on the player
  {
    const focus = veh.pos;
    // the sun rides the street's own axis (ahead of the car, low and slightly off-centre)
    // so the asphalt catches warm light and the towers throw long shadows across it
    const sunA = veh.yaw + 0.34;
    const SUN_DIST = 150, SUN_H = 86;
    SUN_OFF.set(Math.sin(sunA)*SUN_DIST, SUN_H, Math.cos(sunA)*SUN_DIST);
    sun.position.set(focus.x+SUN_OFF.x, SUN_OFF.y, focus.z+SUN_OFF.z);
    sun.target.position.set(focus.x, 0, focus.z);
    sun.target.updateMatrixWorld();
  }

  world.update(veh.pos, dt);

  // ---------- camera + render ----------
  if(mode==='menu'){ orbitCamera(dt); }
  else { updateCamera(dt); }
  updateHud();
  updateGateArrow();
  updateAudio();

  /* stuck watchdog: a race that has been dead still for three seconds, or a car pinned
     against the road edge, goes back on the road instead of losing the run */
  if(active && running && countdown<=0){
    const edge = world.distanceToRoad(veh.pos.x, veh.pos.z) > ROAD_W*0.5 - 2;
    const still = Math.abs(veh.speedKmh) < 2;
    if(still && (mode==='race' || edge)){
      if(slowT === 0){ slowAnchorX = veh.pos.x; slowAnchorZ = veh.pos.z; }
      const drifted = Math.hypot(veh.pos.x - slowAnchorX, veh.pos.z - slowAnchorZ);
      slowT = drifted > 4 ? 0 : slowT + dt;   // a stale speed reading must not teleport a moving car
    } else { slowT = 0; }
    if(slowT > 3){ recoverCar(); toast('رجّعتك للطريق'); }
  } else { slowT = 0; }

  // motion blur strength
  const sT = renderer.shadowMap.enabled===false && adaptive>1 ? 0 : clamp((Math.abs(veh.speedKmh)-45)/110, 0, 0.85);
  fx.style.opacity = String(sT);

  renderScene();
}

/* menu showcase camera: slow orbit around the car */
let orbitT=0;
function orbitCamera(dt){
  orbitT+=dt*0.22;
  const r=9.5, h=3.4;
  camera.position.set(veh.pos.x+Math.cos(orbitT)*r, h, veh.pos.z+Math.sin(orbitT)*r);
  camera.lookAt(veh.pos.x, 0.85, veh.pos.z);
  camera.fov=lerp(camera.fov,50,1-Math.exp(-dt*3)); camera.updateProjectionMatrix();
  camPos.copy(camera.position); camLook.set(veh.pos.x,0.85,veh.pos.z);
  veh.yaw += dt*0.12;
  applyVehicleToModel(veh, carModel, dt);
}

/* ---------------- HUD ---------------- */
const gateArrowEl = document.getElementById('gateArrow');
const gateArrowIcon = document.getElementById('gateArrowIcon');
const gateDistEl = document.getElementById('gateDist');
function updateGateArrow(){
  if(!gateArrowEl) return;
  const g = (mode==='race' && running && gates[activeGate]) ? gates[activeGate] : null;
  if(!g){ gateArrowEl.classList.add('hidden'); return; }
  gateArrowEl.classList.remove('hidden');
  const dx = g.position.x - veh.pos.x, dz = g.position.z - veh.pos.z;
  const rel = Math.atan2(dx, dz) - veh.yaw;
  gateArrowIcon.style.transform = `rotate(${(-rel*180/Math.PI).toFixed(0)}deg)`;
  gateDistEl.textContent = Math.round(Math.hypot(dx, dz)) + ' م';
}
function updateHud(){
  $('#spd').textContent = Math.round(veh.speedKmh);
  $('#hudTime').textContent = mode==='free' ? fmt(raceTime) : fmt(raceTime);
  const g = veh.vLong>0.5 ? String(Math.min(6, 1+Math.floor(veh.speedKmh/32))) : (veh.vLong<-0.5?'R':'');
  $('#gear').textContent = g;
  drawMinimap();
}

/* ---------------- crash sound ---------------- */
function crashSound(power){
  if(!actx||!soundOn) return;
  const t=actx.currentTime;
  const len=Math.floor(actx.sampleRate*0.28);
  const buf=actx.createBuffer(1,len,actx.sampleRate);
  const d=buf.getChannelData(0);
  for(let i=0;i<len;i++){ const k=1-i/len; d[i]=(Math.random()*2-1)*k*k; }
  const src=actx.createBufferSource(); src.buffer=buf;
  const bp=actx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=1100+power*900; bp.Q.value=0.8;
  const g=actx.createGain(); g.gain.value=0.0001;
  src.connect(bp); bp.connect(g); g.connect(actx.destination);
  g.gain.exponentialRampToValueAtTime(0.05+power*0.10, t+0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t+0.26);
  src.start(t);
  const o=actx.createOscillator(), og=actx.createGain();
  o.type='sine'; o.frequency.value=70;
  og.gain.value=0.0001; o.connect(og); og.connect(actx.destination);
  og.gain.exponentialRampToValueAtTime(0.05+power*0.09, t+0.01);
  og.gain.exponentialRampToValueAtTime(0.0001, t+0.22);
  o.start(t); o.stop(t+0.24);
}

/* ---------------- beeps ---------------- */
function beep(freq=660){
  if(!actx||!soundOn) return;
  const o=actx.createOscillator(), g=actx.createGain();
  o.type='triangle'; o.frequency.value=freq;
  g.gain.value=0.0001; o.connect(g); g.connect(actx.destination);
  const t=actx.currentTime;
  g.gain.exponentialRampToValueAtTime(0.06, t+0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t+0.22);
  o.start(t); o.stop(t+0.25);
}

/* ---------------- resize ---------------- */
function onResize(){
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  if(composer) composer.setSize(innerWidth, innerHeight);
  drawFx();
  buildMinimapStatic();
}
addEventListener('resize', onResize);
addEventListener('orientationchange', ()=>setTimeout(onResize,300));

/* ---------------- boot ---------------- */
onResize();
buildStageList();
buildBestList();
{ const sp=laneSpawn(); veh.reset(sp.x,sp.z,sp.h); }
applyVehicleToModel(veh, carModel, 0);
$('#loading').style.opacity='0';
setTimeout(()=>$('#loading').classList.add('hidden'), 420);
requestAnimationFrame(frame);

/* expose a little for debugging / tests */
/* local-only test handle: never exported on the published site */
const DEV_HOST = location.hostname==='localhost' || location.hostname==='127.0.0.1' || location.protocol==='file:';
if(DEV_HOST) window.__game = {get dbg(){return {mode, running, countdown, slowT, paused};}, veh, scene, camera, renderer, sun, world, startRace, startFree, STAGE_DEFS,
  setInput:(o)=>{ forcedInput = o; },
  skipCountdown:()=>{ countdown=0.001; },
  get shake(){ return shakeT; }, get gates(){ return gates; }, get activeGate(){ return activeGate; }, get mode(){ return mode; }};
