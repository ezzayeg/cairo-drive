import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries, mergeVertices } from '../vendor/addons/BufferGeometryUtils.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { RoundedBoxGeometry } from '../vendor/addons/RoundedBoxGeometry.js';

/* =========================================================
   Endless city road — segment pool with instanced geometry
   ========================================================= */
export const SEG_LEN   = 26;      // length of one road segment (m)
export const ROAD_W    = 22;      // road width
export const POOL      = 58;      // segments kept alive
const HALF_POOL        = POOL >> 1;

/* deterministic hash noise so the city never flickers on rebuild */
function hash(n){ let x = Math.sin(n*127.1+311.7)*43758.5453; return x - Math.floor(x); }
function hash2(a,b){ return hash(a*57.13 + b*3.77); }

/* ---------------- textures ---------------- */
function cv(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; }

function roadTexture(){
  const W=512, H=1024;
  const c=cv(W,H), g=c.getContext('2d');
  g.fillStyle='#34383f'; g.fillRect(0,0,W,H);
  // coarse aggregate
  for(let i=0;i<11000;i++){
    const x=Math.random()*W, y=Math.random()*H, a=Math.random()*0.03;
    g.fillStyle = a<0.014 ? 'rgba(150,148,142,'+(a*0.8)+')' : 'rgba(0,0,0,'+(a*1.6)+')';
    g.fillRect(x,y,1.4,1.4);
  }
  // repair patches / oil stains so it isn't a flat sheet
  for(let i=0;i<26;i++){
    const x=Math.random()*W, y=Math.random()*H, w=30+Math.random()*120, h=24+Math.random()*90;
    g.fillStyle='rgba('+(Math.random()<0.5?'0,0,0':'120,128,140')+','+(0.03+Math.random()*0.05)+')';
    g.beginPath(); g.ellipse(x,y,w/2,h/2,Math.random()*3,0,Math.PI*2); g.fill();
  }
  // tyre-wear strips where the wheels run
  const wear=[70,180,330,440];
  for(const wx of wear){
    const gr=g.createLinearGradient(wx-26,0,wx+26,0);
    gr.addColorStop(0,'rgba(0,0,0,0)'); gr.addColorStop(.5,'rgba(0,0,0,0.16)'); gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.fillRect(wx-26,0,52,H);
  }
  // faint tar seams
  for(let i=0;i<5;i++){
    g.fillStyle='rgba(0,0,0,0.18)';
    g.fillRect(0, Math.random()*H, W, 1.5);
  }
  // dashed lane divider (one per direction)
  g.fillStyle='rgba(246,242,228,.9)';
  for(let y=0;y<H;y+=220) g.fillRect(252,y,10,120);
  // solid edge lines
  g.fillStyle='rgba(242,240,230,.62)';
  g.fillRect(18,0,7,H); g.fillRect(W-25,0,7,H);
  // outer lane divider, dashed and slightly worn
  g.fillStyle='rgba(238,236,226,.30)';
  for(let y=60;y<H;y+=220) g.fillRect(148,y,5,96), g.fillRect(359,y,5,96);
  // the paint is worn: scuff the markings with asphalt-coloured nicks
  for(let i=0;i<420;i++){
    const x=Math.random()*W, y=Math.random()*H;
    g.fillStyle='rgba(52,56,63,'+(0.35+Math.random()*0.5)+')';
    g.fillRect(x,y,1+Math.random()*5,1+Math.random()*7);
  }
  // large scale mottling so the surface is not one flat tone
  for(let i=0;i<14;i++){
    const x=Math.random()*W, y=Math.random()*H, rr=60+Math.random()*160;
    const gr=g.createRadialGradient(x,y,0,x,y,rr);
    const dark=Math.random()<0.55;
    gr.addColorStop(0, dark?'rgba(0,0,0,0.10)':'rgba(150,150,145,0.06)');
    gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.beginPath(); g.arc(x,y,rr,0,7); g.fill();
  }
  // ambient occlusion: the asphalt darkens where it meets the kerb
  for(const [x0,x1] of [[0,44],[W-44,W]]){
    const gr=g.createLinearGradient(x0,0,x1,0);
    const dark=x0===0?1:0;
    gr.addColorStop(dark,'rgba(0,0,0,0.55)'); gr.addColorStop(dark?0:1,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.fillRect(Math.min(x0,x1),0,Math.abs(x1-x0),H);
  }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.anisotropy=8; t.colorSpace=THREE.SRGBColorSpace;
  return t;
}

/* concrete / kerb stone: beveled edge plus a real surface instead of flat grey */
function concreteTexture(){
  const W=256,H=256, c=cv(W,H), g=c.getContext('2d');
  g.fillStyle='#4a4e57'; g.fillRect(0,0,W,H);
  for(let i=0;i<14000;i++){
    const a=Math.random()*0.09;
    g.fillStyle = Math.random()<0.5 ? 'rgba(255,255,255,'+a+')' : 'rgba(0,0,0,'+(a*1.6)+')';
    g.fillRect(Math.random()*W, Math.random()*H, 2, 2);
  }
  // expansion joints between pavement slabs
  g.strokeStyle='rgba(0,0,0,0.35)'; g.lineWidth=2;
  for(let y=0;y<H;y+=64){ g.beginPath(); g.moveTo(0,y); g.lineTo(W,y); g.stroke(); }
  for(let x=0;x<W;x+=64){ g.beginPath(); g.moveTo(x,0); g.lineTo(x,H); g.stroke(); }
  for(let i=0;i<24;i++){
    g.fillStyle='rgba(0,0,0,'+(0.03+Math.random()*0.05)+')';
    g.beginPath(); g.ellipse(Math.random()*W,Math.random()*H,8+Math.random()*26,6+Math.random()*18,Math.random()*3,0,Math.PI*2); g.fill();
  }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.colorSpace=THREE.SRGBColorSpace;
  return t;
}

/* soft contact shadow: dark core fading to nothing, used under every car */
function contactShadowTexture(){
  const W=128, c=cv(W,W), g=c.getContext('2d');
  const gr=g.createRadialGradient(W/2,W/2,W*0.05,W/2,W/2,W*0.5);
  gr.addColorStop(0,'rgba(255,255,255,0.95)');
  gr.addColorStop(0.55,'rgba(255,255,255,0.55)');
  gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr; g.fillRect(0,0,W,W);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.NoColorSpace;
  return t;
}

/* greyscale roughness map so the asphalt is not uniformly glossy */
function roadRoughness(){
  const W=256,H=256, c=cv(W,H), g=c.getContext('2d');
  g.fillStyle='#b4b4b4'; g.fillRect(0,0,W,H);
  for(let i=0;i<2600;i++){
    const a=Math.random()*0.16;
    g.fillStyle='rgba('+(Math.random()<0.5?0:255)+','+(Math.random()<0.5?0:255)+','+(Math.random()<0.5?0:255)+','+a+')';
    g.fillRect(Math.random()*W,Math.random()*H,2,2);
  }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4;
  return t;
}

/* realistic-ish facades: window grid, sills, balconies, lit rooms */
function facadeTexture(kind, seed, colsOverride, rowsOverride){
  const r=(n)=>hash2(seed,n);
  const W=512, H=1024;
  const c=cv(W,H), g=c.getContext('2d');
  const e=cv(W,H), ge=e.getContext('2d');
  ge.fillStyle='#000'; ge.fillRect(0,0,W,H);

  let base='#3a3d44', cols=6, rows=22, winW=0.56, winH=0.52, litChance=0.34, shopRow=true;
  if(kind===1){ base='#2b3038'; cols=7; rows=26; winW=0.72; winH=0.58; litChance=0.42; shopRow=true; } // office tower
  if(kind===2){ base='#4a4038'; cols=5; rows=14; winW=0.50; winH=0.46; litChance=0.30; shopRow=true; } // old block
  if(kind===3){ base='#33383f'; cols=8; rows=30; winW=0.80; winH=0.62; litChance=0.5; shopRow=false; } // glass tower
  if(kind===4){ base='#5a4a3c'; cols=6; rows=16; winW=0.44; winH=0.40; litChance=0.26; shopRow=true; }  // brick residential
  if(kind===5){ base='#2a2f36'; cols=9; rows=34; winW=0.86; winH=0.70; litChance=0.55; shopRow=false; } // dark glass
  if(kind===6){ base='#6b6357'; cols=5; rows=12; winW=0.52; winH=0.50; litChance=0.22; shopRow=true; }   // low old block
  /* the grid follows the real size of the building, so one window is always about the
     same physical size instead of stretching over two floors */
  if(colsOverride) cols = colsOverride;
  if(rowsOverride) rows = rowsOverride;

  g.fillStyle=base; g.fillRect(0,0,W,H);
  // street-level shopfronts: warm lit glass + awnings, so the ground floor reads as shops
  if(shopRow){
    const bandH=H*0.085, bandY=H-bandH;
    g.fillStyle='#14161c'; g.fillRect(0,bandY,W,bandH);
    const shops=4+Math.floor(r(77)*4);
    const sw=W/shops;
    const awn=['#a3232a','#1d6b3f','#1f4f8f','#b8862a','#6a2b6f','#2b7d7a'];
    for(let i=0;i<shops;i++){
      const x=i*sw;
      const litS = r(i*13+3) > 0.25;
      g.fillStyle = litS ? 'rgba(255,208,150,0.92)' : 'rgba(26,30,38,0.95)';
      g.fillRect(x+sw*0.10, bandY+bandH*0.34, sw*0.80, bandH*0.62);
      g.fillStyle = awn[Math.floor(r(i*7+1)*awn.length)%awn.length];
      g.fillRect(x+sw*0.06, bandY+bandH*0.12, sw*0.88, bandH*0.22);
      g.fillStyle='rgba(0,0,0,0.35)';
      g.fillRect(x+sw*0.06, bandY+bandH*0.30, sw*0.88, bandH*0.05);
      if(litS){ ge.fillStyle='rgba(255,196,130,0.85)'; ge.fillRect(x+sw*0.10, bandY+bandH*0.34, sw*0.80, bandH*0.62); }
    }
  }
  // concrete / panel noise
  for(let i=0;i<9000;i++){ g.fillStyle='rgba(255,255,255,'+r(i)*0.05+')'; g.fillRect(r(i*2)*W,r(i*3)*H,2.5,2.5); }
  for(let i=0;i<40;i++){ g.fillStyle='rgba(0,0,0,0.06)'; g.fillRect(0,r(i*7)*H,W,1.5); }

  const cw=W/cols, ch=H/rows;
  const topRow = shopRow ? 1 : 0;
  for(let y=topRow;y<rows;y++){
    for(let x=0;x<cols;x++){
      const px=x*cw+cw*(1-winW)/2, py=y*ch+ch*(1-winH)/2;
      const ww=cw*winW, wh=ch*winH;
      const lit = r(y*31+x*7) < litChance;
      // recessed reveal: dark cavity around the opening, lit lintel above, bright sill below
      g.fillStyle='rgba(0,0,0,0.62)'; g.fillRect(px-4,py-4,ww+8,wh+8);
      g.fillStyle='rgba(0,0,0,0.34)'; g.fillRect(px-7,py-7,ww+14,wh+14);
      g.fillStyle='rgba(255,255,255,0.13)'; g.fillRect(px-8,py-9,ww+16,3);
      if(kind===3){
        g.fillStyle= lit ? 'rgba(180,205,240,0.85)' : 'rgba(30,42,60,0.9)';
        g.fillRect(px,py,ww,wh);
      } else {
        g.fillStyle= lit ? 'rgba(255,214,158,0.95)' : 'rgba(18,22,30,0.92)';
        g.fillRect(px,py,ww,wh);
        // blinds / interior gradient
        if(lit && r(y*13+x*5)>0.5){ g.fillStyle='rgba(255,180,110,0.35)'; g.fillRect(px,py,ww,wh*0.4); }
      }
      if(lit){
        ge.fillStyle = kind===3 ? 'rgba(150,190,240,'+(0.5+r(y*3)*0.35)+')'
                                : 'rgba(255,'+(190+Math.floor(r(y*5)*50))+',150,'+(0.55+r(x*9)*0.4)+')';
        ge.fillRect(px,py,ww,wh);
      } else {
        ge.fillStyle='rgba(40,60,90,0.08)'; ge.fillRect(px,py,ww,wh);
      }
      // inner shadow from the lintel + jamb, so the glass sits behind the wall plane
      const grad=g.createLinearGradient(px,py,px,py+wh*0.45);
      grad.addColorStop(0,'rgba(0,0,0,0.55)'); grad.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=grad; g.fillRect(px,py,ww,wh*0.45);
      const grad2=g.createLinearGradient(px,py,px+ww*0.30,py);
      grad2.addColorStop(0,'rgba(0,0,0,0.38)'); grad2.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=grad2; g.fillRect(px,py,ww*0.30,wh);
      // sill: bright lip with a hard shadow under it
      g.fillStyle='rgba(255,255,255,0.20)'; g.fillRect(px-9,py+wh+6,ww+18,4);
      g.fillStyle='rgba(0,0,0,0.40)'; g.fillRect(px-9,py+wh+10,ww+18,3);
    }
    // floor band / balcony
    if(kind!==3 && r(y*17)>0.45){
      g.fillStyle='rgba(0,0,0,0.22)'; g.fillRect(0,y*ch+ch-3,W,3);
      g.fillStyle='rgba(255,255,255,0.06)'; g.fillRect(0,y*ch+ch,W,2);
    }
    // balcony: a slab with railing bars on alternating floors
    if(kind!==3 && kind!==5 && r(y*23+7)>0.62){
      const by=y*ch+ch-1;
      g.fillStyle='rgba(0,0,0,0.45)'; g.fillRect(0,by, W, 4);            // slab shadow
      g.fillStyle='rgba(190,186,176,0.55)'; g.fillRect(0,by-2, W, 2);    // slab edge
      g.strokeStyle='rgba(30,32,38,0.55)'; g.lineWidth=1.4;
      for(let bx2=6;bx2<W;bx2+=13){ g.beginPath(); g.moveTo(bx2,by-16); g.lineTo(bx2,by-2); g.stroke(); }
      g.strokeStyle='rgba(30,32,38,0.5)'; g.lineWidth=2;
      g.beginPath(); g.moveTo(0,by-16); g.lineTo(W,by-16); g.stroke();
    }
  }
  // grime + contact darkening at both ends of the wall (street level and parapet)
  {
    const grB=g.createLinearGradient(0,H,0,H*0.88);
    grB.addColorStop(0,'rgba(0,0,0,0.50)'); grB.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=grB; g.fillRect(0,H*0.88,W,H*0.12);
    const grT=g.createLinearGradient(0,0,0,H*0.10);
    grT.addColorStop(0,'rgba(0,0,0,0.50)'); grT.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=grT; g.fillRect(0,0,W,H*0.10);
  }
  // ground floor: doors, steps and signage blocks between the shopfronts
  {
    const bandH=H*0.085, bandY=H-bandH;
    const doors=3+Math.floor(r(91)*3), dw=W/(doors*2);
    for(let i=0;i<doors;i++){
      const dx=W*(0.12+ i*0.30)+r(i*11)*18;
      g.fillStyle='rgba(14,16,20,0.9)'; g.fillRect(dx, bandY+bandH*0.18, dw*0.9, bandH*0.80);
      g.fillStyle='rgba(255,220,170,0.22)'; g.fillRect(dx+2, bandY+bandH*0.22, dw*0.9-4, bandH*0.30);
      g.fillStyle='rgba(0,0,0,0.35)'; g.fillRect(dx-4, bandY+bandH*0.95, dw*0.9+8, 4);
    }
  }
  // ground floor: shopfronts with warm light
  if(shopRow){
    g.fillStyle='#15171c'; g.fillRect(0,0,W,ch);
    for(let x=0;x<cols;x++){
      const px=x*cw+4;
      g.fillStyle= r(x*23)>0.35 ? 'rgba(255,200,130,0.85)' : 'rgba(40,55,80,0.85)';
      g.fillRect(px, ch*0.22, cw-8, ch*0.62);
      ge.fillStyle= r(x*23)>0.35 ? 'rgba(255,190,120,0.8)' : 'rgba(30,50,80,0.25)';
      ge.fillRect(px, ch*0.22, cw-8, ch*0.62);
    }
  }
  const map=new THREE.CanvasTexture(c); map.colorSpace=THREE.SRGBColorSpace;
  const em=new THREE.CanvasTexture(e); em.colorSpace=THREE.SRGBColorSpace;
  for(const t of [map,em]){ t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=2; }
  return {map,em};
}

export function shadowTexture(){
  const c=cv(128,128), g=c.getContext('2d');
  const gr=g.createRadialGradient(64,64,4,64,64,62);
  gr.addColorStop(0,'rgba(0,0,0,.60)'); gr.addColorStop(.55,'rgba(0,0,0,.28)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(c);
}

function glowTexture(){
  const c=cv(64,64), g=c.getContext('2d');
  const gr=g.createRadialGradient(32,32,0,32,32,32);
  gr.addColorStop(0,'rgba(255,235,180,1)'); gr.addColorStop(.35,'rgba(255,195,115,.55)'); gr.addColorStop(1,'rgba(255,150,60,0)');
  g.fillStyle=gr; g.fillRect(0,0,64,64);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}

/* =========================================================
   world
   ========================================================= */
export function buildWorld(scene){
  const group=new THREE.Group(); scene.add(group);

  // ground plane under the whole world: you never see empty void past the pavement
  {
    const gGeo=new THREE.PlaneGeometry(4000,4000); gGeo.rotateX(-Math.PI/2);
    const gMat=new THREE.MeshStandardMaterial({color:0x191c21,roughness:.98,metalness:0});
    const ground=new THREE.Mesh(gGeo,gMat);
    ground.position.y=-0.08; ground.receiveShadow=true; ground.frustumCulled=false;
    group.add(ground);
  }

  /* ---------- road centreline ---------- */
  const nodes=[{x:0,z:0,h:0}];
  let curv=0;
  function pushNode(){
    const last=nodes[nodes.length-1];
    const n=nodes.length;
    curv += (hash(n*7.3)-0.5)*0.0016;
    curv = Math.max(-0.0062, Math.min(0.0062, curv));
    const h = last.h + curv*SEG_LEN;
    nodes.push({ x: last.x + Math.sin(h)*SEG_LEN, z: last.z + Math.cos(h)*SEG_LEN, h });
  }
  while(nodes.length < POOL+6) pushNode();

  /* ---------- geometry ---------- */
  const roadGeo=new THREE.PlaneGeometry(ROAD_W, SEG_LEN*1.02);
  roadGeo.rotateX(-Math.PI/2);
  const rt=roadTexture();
  const roadMat=new THREE.MeshStandardMaterial({map:rt,color:0xfff2e0,roughnessMap:roadRoughness(),roughness:1.0,metalness:0.0,envMapIntensity:.03});
  const roadI=new THREE.InstancedMesh(roadGeo, roadMat, POOL);

  const boxGeo=new THREE.BoxGeometry(1,1,1);
  const kerbGeo=new RoundedBoxGeometry(1,1,1,2,0.07);
  const kerbMat=new THREE.MeshStandardMaterial({map:concreteTexture(),color:0xc6c8cb,roughness:.88,metalness:.04,envMapIntensity:.4});
  const kerbI=new THREE.InstancedMesh(kerbGeo, kerbMat, POOL*2);

  // building variants
  const VAR=[
    {kind:0, w:20, h:34, d:18, tint:0x8f8b84},
    {kind:1, w:22, h:58, d:20, tint:0x7d8898},
    {kind:2, w:18, h:22, d:16, tint:0x9c8b78},
    {kind:3, w:24, h:82, d:22, tint:0x8fa4c0},
    {kind:4, w:19, h:26, d:17, tint:0xa89478},
    {kind:5, w:25, h:96, d:23, tint:0x8090a8},
    {kind:6, w:17, h:18, d:15, tint:0xa79c8a},
  ];
  const bldMeshes=[];
  VAR.forEach((v,i)=>{ for(let rep2=0;rep2<2;rep2++) bldMeshes.push(null); });
  const bldVariant=[];
  VAR.forEach((v,i)=>{
    const WCOLS = Math.max(3, Math.round(v.w/3.1));
    const WROWS = Math.max(4, Math.round(v.h/3.4));
    const tex=facadeTexture(v.kind, 1000+i*37, WCOLS, WROWS);
    // window reveals: derive a bump map from the facade canvas so lit windows sit in shadowed recesses
    const bump=tex.map.clone(); bump.needsUpdate=true;
    const mat=new THREE.MeshStandardMaterial({
      map:tex.map, bumpMap:bump, bumpScale:0.9,
      emissiveMap:tex.em, emissive:0xffffff, emissiveIntensity:1.05,
      roughness: v.kind===3? .25 : .78, metalness: v.kind===3? .55 : .12,
      envMapIntensity: v.kind===3? 1.2 : .5,
      color:new THREE.Color(v.tint).multiplyScalar(0.80)
    });
    const tex2=facadeTexture(v.kind, 5000+i*61, WCOLS, WROWS);
    const mat2=new THREE.MeshStandardMaterial({
      map:tex2.map, bumpMap:tex2.map.clone(), bumpScale:0.9,
      emissiveMap:tex2.em, emissive:0xffffff, emissiveIntensity:1.05,
      roughness: v.kind===3? .25 : .78, metalness: v.kind===3? .55 : .12,
      envMapIntensity: v.kind===3? 1.2 : .5,
      color:new THREE.Color(v.tint).multiplyScalar(0.62)
    });
    mat2.bumpMap.needsUpdate=true;
    const m=new THREE.InstancedMesh(boxGeo, mat, POOL);
    const m2=new THREE.InstancedMesh(boxGeo, mat2, POOL);
    m.frustumCulled=false; m2.frustumCulled=false;
    bldMeshes[i*2]=m; bldMeshes[i*2+1]=m2;
    bldVariant.push({kind:v.kind});
  });
  // rooftop clutter + setbacks share one instanced box
  const roofMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9});
  const roofI=new THREE.InstancedMesh(boxGeo, roofMat, POOL*12);


  // lamps + trees + parked cars
  const lampPole=(()=>{
    const parts=[];
    const pole=new THREE.CylinderGeometry(0.13,0.19,7.4,8); pole.translate(0,0,0); parts.push(pole);
    const arm=new THREE.CylinderGeometry(0.10,0.10,1.7,6); arm.rotateZ(Math.PI/2); arm.translate(-0.8,3.55,0); parts.push(arm);
    const head=new THREE.BoxGeometry(1.0,0.20,0.42); head.translate(-1.55,3.46,0); parts.push(head);
    const m=mergeGeometries(parts,false); m.computeVertexNormals(); return m;
  })();
  const lampMat=new THREE.MeshStandardMaterial({color:0x2b3037,roughness:.55,metalness:.65});
  const lampI=new THREE.InstancedMesh(lampPole, lampMat, POOL*2);
  // soft pool of light on the asphalt under each lamp (flat, so it never blocks the view)
  const poolGeo=new THREE.PlaneGeometry(7.5,7.5); poolGeo.rotateX(-Math.PI/2);
  const poolMat=new THREE.MeshBasicMaterial({map:glowTexture(), color:0xffc07a, transparent:true,
    opacity:0.20, depthWrite:false, blending:THREE.AdditiveBlending});
  const lampPoolI=new THREE.InstancedMesh(poolGeo, poolMat, POOL*2);
  lampPoolI.frustumCulled=false; lampPoolI.renderOrder=2;
  const treeTrunk=new THREE.CylinderGeometry(0.26,0.34,4.0,6);
  const trunkMat=new THREE.MeshStandardMaterial({color:0x3a2a1c,roughness:.95});
  const trunkI=new THREE.InstancedMesh(treeTrunk, trunkMat, POOL*2);
  /* canopy: a few lumped spheres instead of one green ball */
  const leafGeo=(()=>{
    const parts=[];
    const lumps=[[0,0.1,0,2.3],[1.35,0.7,0.5,1.55],[-1.25,0.9,-0.55,1.45],[0.45,1.5,-0.35,1.3]];
    for(const [x,y,z,r] of lumps){
      const gg=new THREE.IcosahedronGeometry(r,1);
      gg.translate(x,y,z);
      parts.push(gg);
    }
    const merged=mergeGeometries(parts,false);
    merged.computeVertexNormals();
    return merged;
  })();
  const leafMat=new THREE.MeshStandardMaterial({color:0x2c6b3a,roughness:.92,flatShading:true});
  const leafI=new THREE.InstancedMesh(leafGeo, leafMat, POOL*2);

  // ---- traffic cars: real proportions, read as a car from 20 m ----
  // a box whose top face is pulled in, so the cabin has a sloped windscreen and roofline
  function taperBox(w,h,d,sx,sz){
    const g=new THREE.BoxGeometry(w,h,d,1,1,1);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      if(p.getY(i) > 0){ p.setX(i, p.getX(i)*sx); p.setZ(i, p.getZ(i)*sz); }
    }
    g.computeVertexNormals();
    return g;
  }
  function sedanGeo(){
    const parts=[];
    const sill=new THREE.BoxGeometry(1.64,0.34,4.34); sill.translate(0,0.44,0);
    const belt=new THREE.BoxGeometry(1.80,0.34,4.20); belt.translate(0,0.74,-0.02);
    const hood=new THREE.BoxGeometry(1.72,0.12,1.25); hood.translate(0,0.90,1.42);
    const boot=new THREE.BoxGeometry(1.70,0.14,0.95); boot.translate(0,0.93,-1.62);
    const cab =taperBox(1.66,0.56,2.42,0.80,0.62); cab.translate(0,1.16,-0.10);
    const roof=new THREE.BoxGeometry(1.30,0.06,1.36); roof.translate(0,1.45,-0.16);
    parts.push(sill,belt,hood,boot,cab,roof);
    return mergeGeometries(parts,false);
  }
  function vanGeo(){
    const parts=[];
    const body=new THREE.BoxGeometry(1.84,1.34,4.90); body.translate(0,1.00,-0.10);
    const nose=taperBox(1.86,0.50,0.90,0.92,0.70); nose.translate(0,0.78,2.35);
    const cab =taperBox(1.88,0.52,1.10,0.94,0.80); cab.translate(0,1.62,1.55);
    const top=new THREE.BoxGeometry(1.90,0.10,4.40); top.translate(0,1.70,-0.25);
    parts.push(body,nose,cab,top);
    return mergeGeometries(parts,false);
  }
  function tyreGeo(){
    const parts=[];
    for(const [x,z] of [[-0.86,1.36],[0.86,1.36],[-0.86,-1.36],[0.86,-1.36]]){
      const g=new THREE.CylinderGeometry(0.35,0.35,0.25,12);
      g.rotateZ(Math.PI/2); g.translate(x,0.34,z); parts.push(g);
    }
    return mergeGeometries(parts,false);
  }
  function rimGeo(){
    const parts=[];
    for(const [x,z] of [[-0.86,1.36],[0.86,1.36],[-0.86,-1.36],[0.86,-1.36]]){
      const g=new THREE.CylinderGeometry(0.21,0.21,0.27,10);
      g.rotateZ(Math.PI/2); g.translate(x,0.34,z); parts.push(g);
    }
    return mergeGeometries(parts,false);
  }
  const carBody=sedanGeo();
  const carCabin=vanGeo();
  const carTyre=tyreGeo();
  const carRim=rimGeo();
  const pBodyMat=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.32,metalness:.35,clearcoat:1,clearcoatRoughness:.12,envMapIntensity:1.1});
  const pCabMat=new THREE.MeshPhysicalMaterial({color:0x0a0e16,roughness:.1,metalness:.9,clearcoat:1,envMapIntensity:1.3});
  const tyreMat=new THREE.MeshStandardMaterial({color:0x0b0c0f,roughness:.95,metalness:.02});
  const rimMat2=new THREE.MeshStandardMaterial({color:0x9aa3b0,roughness:.35,metalness:.85});
  const pBodyI=new THREE.InstancedMesh(carBody,pBodyMat,POOL*2);
  const pCabI=new THREE.InstancedMesh(carTyre,tyreMat,POOL*2);   // parked cars get wheels

  roadI.receiveShadow = true; kerbI.receiveShadow = true;
  bldMeshes.forEach(m=>{ m.castShadow = true; m.receiveShadow = true; });
  group.add(roadI,kerbI,roofI,lampI,lampPoolI,trunkI,leafI,pBodyI,pCabI,...bldMeshes);

  // lamp glow points
  const glowGeo=new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POOL*2*3),3));
  const glowPts=new THREE.Points(glowGeo, new THREE.PointsMaterial({
    map:glowTexture(), size:3.2, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    color:0xffd39a, opacity:.55, sizeAttenuation:true
  }));
  glowPts.frustumCulled=false; group.add(glowPts);

  /* ---- real car models for traffic (Kenney Car Kit, CC0) ---- */
  const MODELS = ['t0_sedan','t1_sedan','t2_sedan','t3_sports','t4_hatch','t5_suv','t6_suv','t7_van','t8_taxi'];
  const NM = MODELS.length;
  const PARK_MAX = 18;
  const movSlots = 2;                       // 16 moving cars over 9 models
  const parkSlots = Math.ceil(PARK_MAX/NM);
  const modelMeshes = [];
  const _mm = new THREE.Matrix4();
  function hideSlot(mesh, i){ _mm.makeScale(0.0001,0.0001,0.0001); _mm.setPosition(0,-9999,0); mesh.setMatrixAt(i,_mm); }
  function prepModel(gltf){
    gltf.scene.updateMatrixWorld(true);
    const geos=[];
    gltf.scene.traverse(o=>{
      if(o.isMesh && o.geometry){
        const g=o.geometry.clone();
        const nm=(o.name||'')+' '+(o.parent&&o.parent.name||'');
        // Kenney wheels are undersized for a real car: grow each wheel about its own centre
        if(/wheel|tyre|tire|rim/i.test(nm)){ g.computeBoundingBox(); const c=new THREE.Vector3(); g.boundingBox.getCenter(c); g.translate(-c.x,-c.y,-c.z); g.scale(1.22,1.22,1.22); g.translate(c.x,c.y,c.z); }
        g.applyMatrix4(o.matrixWorld); geos.push(g);
      }
    });
    if(!geos.length) return null;
    // GLB attributes arrive interleaved; merge needs plain buffer attributes
    const nonIdx = geos.map(g=>{
      let gg = g.index ? g.toNonIndexed() : g;
      const out = new THREE.BufferGeometry();
      for(const key in gg.attributes){
        const a = gg.attributes[key];
        const arr = new Float32Array(a.count*a.itemSize);
        for(let i=0;i<a.count;i++){
          arr[i*a.itemSize]   = a.getX(i);
          arr[i*a.itemSize+1] = a.getY(i);
          if(a.itemSize>2) arr[i*a.itemSize+2] = a.getZ(i);
          if(a.itemSize>3) arr[i*a.itemSize+3] = a.getW(i);
        }
        out.setAttribute(key, new THREE.BufferAttribute(arr, a.itemSize));
      }
      return out;
    });
    let merged = mergeGeometries(nonIdx, false);
    if(!merged) merged = mergeGeometries(nonIdx.map(g=>{ g.deleteAttribute('uv1'); return g; }), false);
    if(!merged) return null;
    merged.computeBoundingBox();
    const size=new THREE.Vector3(); merged.boundingBox.getSize(size);
    if(size.x > size.z){ merged.rotateY(Math.PI/2); merged.computeBoundingBox(); merged.boundingBox.getSize(size); }
    const targetLen = 4.5;
    const sc = targetLen/Math.max(size.z,0.001);
    merged.scale(sc,sc,sc);
    merged.computeBoundingBox();
    const bb=merged.boundingBox;
    merged.translate(-(bb.min.x+bb.max.x)/2, -bb.min.y, -(bb.min.z+bb.max.z)/2);
    // Kenney bodies are too wide and too tall for their length: slim them so they read as cars
    merged.scale(0.92, 0.95, 1.0);
    merged.translate(0, 0, 0);
    // soften the low-poly look: weld the panels and use smooth normals
    merged.deleteAttribute('normal');
    merged.deleteAttribute('tangent');
    const welded = mergeVertices(merged, 1e-4);
    welded.computeVertexNormals();
    return welded;
  }
  {
    const loader = new GLTFLoader();
    MODELS.forEach((name,i)=>{
      loader.load('./vendor/traffic/baked/'+name+'.glb', (gltf)=>{
        const geo = prepModel(gltf);
        if(!geo){ console.warn('traffic model failed to merge: '+name); return; }
        let mat = null;
        gltf.scene.traverse(o=>{ if(o.isMesh && o.material && !mat) mat = o.material; });
        if(mat){
          // PBR + clear coat so traffic paint reflects the city like the player's car
          mat = new THREE.MeshPhysicalMaterial({
            map: mat.map || null,
            color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
            metalness: 0.2, roughness: 0.45,
            clearcoat: 0.85, clearcoatRoughness: 0.18,
            envMapIntensity: 1.0
          });
        }
        const mesh = new THREE.InstancedMesh(geo, mat||new THREE.MeshStandardMaterial({color:0xcccccc}), movSlots+parkSlots);
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        for(let k=0;k<movSlots+parkSlots;k++) hideSlot(mesh,k);
        group.add(mesh);
        modelMeshes[i] = { mesh };
        if(modelMeshes.filter(Boolean).length === NM){
          // real models are in: retire the blocky placeholders
          tSedanI.visible=false; tVanI.visible=false; tTyreI.visible=false; tRimI.visible=false;
          pBodyI.visible=false; pCabI.visible=false;
        }
      }, undefined, (e)=>{ console.warn('traffic model load error '+name+': '+(e&&e.message?e.message:e)); });
    });
  }

  /* one real sports car in the mix: Khronos CarConcept (CC-BY-4.0).
     Merged per part-role instead of per glTF material: 57 meshes / 31 materials collapse to a handful of draw calls. */
  const sportMeshes=[];
  const sportPos={x:0,z:0,h:0,on:false};
  const SPORT_SLOT_CAR=13;                 // this moving car is the sports car instead of a Kenney model
  {
    const loader=new GLTFLoader();
    const SKIP=/interior|engine|dash|pedal|floormat|seat|steer|mirror|emblem|badge|brake|suspension|undercarriage|logo|wiper|exhaust|grill/i;
    const ROLE_MAT={
      paint: ()=>new THREE.MeshPhysicalMaterial({color:0x9b111e, metalness:0.42, roughness:0.20, clearcoat:1.0, clearcoatRoughness:0.06, envMapIntensity:1.3}),
      glass: ()=>new THREE.MeshPhysicalMaterial({color:0x0a0e14, metalness:0.0, roughness:0.05, transparent:true, opacity:0.62, envMapIntensity:1.5, clearcoat:1.0}),
      light: ()=>new THREE.MeshStandardMaterial({color:0xfff4d6, emissive:0xffe6b0, emissiveIntensity:0.9, roughness:0.25}),
      amber: ()=>new THREE.MeshStandardMaterial({color:0xff5a22, emissive:0x7a1e00, emissiveIntensity:0.7, roughness:0.35}),
      plate: ()=>new THREE.MeshStandardMaterial({color:0xe9e9df, roughness:0.6}),
      trim:  ()=>new THREE.MeshStandardMaterial({color:0x14171c, metalness:0.65, roughness:0.45}),
      tyre:  ()=>new THREE.MeshStandardMaterial({color:0x0d0e10, roughness:0.92}),
      rim:   ()=>new THREE.MeshStandardMaterial({color:0xb7bcc4, metalness:0.95, roughness:0.22}),
      mech:  ()=>new THREE.MeshStandardMaterial({color:0x101216, metalness:0.5, roughness:0.6})
    };
    // gltfpack collapsed the car to one mesh with one primitive per material, so the material name is the only signal left
    const PAL={ PaletteMaterial001:'glass', PaletteMaterial002:'trim', PaletteMaterial003:'trim',
                PaletteMaterial004:'trim', PaletteMaterial005:'trim', PaletteMaterial006:'paint',
                PaletteMaterial007:'paint', PaletteMaterial008:'amber', PaletteMaterial009:'light',
                PaletteMaterial010:'trim', PaletteMaterial011:'mech' };
    function roleOf(meshName, matName){
      if(matName && PAL[matName]) return PAL[matName];
      const n=((matName||'')+' '+(meshName||'')).toLowerCase();
      if(/windshield|window|glass/.test(n)) return 'glass';
      if(/headlight/.test(n)) return 'light';
      if(/turnsignal|taillight|signal/.test(n)) return 'amber';
      if(/license|plate/.test(n)) return 'plate';
      if(/tireside|tire|tyre/.test(n)) return 'tyre';
      if(/rim/.test(n)) return 'rim';
      if(/gasket|handle|hardware/.test(n)) return 'trim';
      if(/paint|body|door|roof|hood|panel|palette/.test(n)) return 'paint';
      return 'mech';
    }
    loader.load('./vendor/models/traffic_car.glb', (gltf)=>{
      gltf.scene.updateMatrixWorld(true);
      const groups=new Map();
      gltf.scene.traverse(o=>{
        if(!o.isMesh || !o.geometry) return;
        if(SKIP.test(o.name||'')) return;
        const role=roleOf(o.name, o.material&&o.material.name);
        const g=o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for(const k of Object.keys(g.attributes)) if(k!=='position'&&k!=='normal') g.deleteAttribute(k);
        if(!g.attributes.normal) g.computeVertexNormals();
        g.applyMatrix4(o.matrixWorld);
        if(!groups.has(role)) groups.set(role,[]);
        groups.get(role).push(g);
      });
      if(!groups.size){ console.warn('sport car: no meshes'); return; }
      const box=new THREE.Box3();
      const measure=()=>{ box.makeEmpty(); for(const geos of groups.values()) for(const g of geos){ g.computeBoundingBox(); box.union(g.boundingBox); } };
      measure();
      const size=new THREE.Vector3(); box.getSize(size);
      if(size.x>size.z){                                  // model authored along X: stand it along Z like every other car
        for(const geos of groups.values()) for(const g of geos) g.rotateY(Math.PI/2);
        measure(); box.getSize(size);
      }
      const sc=4.6/Math.max(size.z,0.001);
      const cx=(box.min.x+box.max.x)/2, cz=(box.min.z+box.max.z)/2, cy=box.min.y;
      for(const [role,geos] of groups){
        const merged=mergeGeometries(geos,false);
        if(!merged) continue;
        merged.scale(sc,sc,sc);
        merged.translate(-cx*sc, -cy*sc, -cz*sc);
        const im=new THREE.InstancedMesh(merged, ROLE_MAT[role]?ROLE_MAT[role]():ROLE_MAT.mech(), 2);
        im.frustumCulled=false; im.castShadow=true; im.receiveShadow=false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        hideSlot(im,0); hideSlot(im,1);
        group.add(im);
        sportMeshes.push(im);
      }
      console.log('sport car ready: '+sportMeshes.length+' draw calls');
    }, undefined, (e)=>{ console.warn('sport car load error: '+(e&&e.message?e.message:e)); });
  }

  /* moving traffic */
  const TC=16;
  const tSedanI=new THREE.InstancedMesh(carBody,pBodyMat,Math.ceil(TC/2));
  const tVanI  =new THREE.InstancedMesh(carCabin,pCabMat,Math.floor(TC/2));
  const tTyreI =new THREE.InstancedMesh(carTyre,tyreMat,TC);
  const tRimI  =new THREE.InstancedMesh(carRim,rimMat2,TC);
  tSedanI.frustumCulled=false; tVanI.frustumCulled=false; tTyreI.frustumCulled=false; tRimI.frustumCulled=false;
  group.add(tSedanI,tVanI,tTyreI,tRimI);

  /* street clutter: crosswalk stripes, kerbside props, warm light spilling from shopfronts,
     and a contact shadow under every moving car */
  const stripeMat=new THREE.MeshStandardMaterial({color:0xe4e0d2,roughness:.86,metalness:.02});
  const stripeI=new THREE.InstancedMesh(boxGeo,stripeMat,POOL*6);
  stripeI.frustumCulled=false; stripeI.receiveShadow=true;
  const propMat=new THREE.MeshStandardMaterial({color:0x7f858e,roughness:.72,metalness:.25});
  const propI=new THREE.InstancedMesh(boxGeo,propMat,POOL*4);
  propI.frustumCulled=false; propI.castShadow=true; propI.receiveShadow=true;
  const shadowGeoP=new THREE.PlaneGeometry(1,1); shadowGeoP.rotateX(-Math.PI/2);
  const shadowMatT=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.55,alphaMap:contactShadowTexture(),depthWrite:false});
  const tShadowI=new THREE.InstancedMesh(shadowGeoP,shadowMatT,TC);
  tShadowI.frustumCulled=false;
  group.add(stripeI,propI,tShadowI);
  const tCars=[];
  const tp=[]; for(let i=0;i<TC;i++) tp.push({x:0,z:0});
  for(let i=0;i<TC;i++){
    tCars.push({
      f: 1.5+hash(i*5.3)*22.0,
      dir: i%2===0?1:-1,
      /* right-hand traffic (Egypt): same-direction cars sit right of the centre line */
      lane: (i%2===0?-1:1)*ROAD_W*0.21,
      speed: 13+hash(i*2.1)*11,
      cur: 13,
      van: i%2===1,
      slot: Math.floor(i/2)
    });
  }
  const tColor=[0x9aa0a8,0x2b2f36,0x7d2027,0x1d2430,0xbfc3c8,0x4a5158,0x8b8f94,0x2f3a46,0x6d7076,0x35506b];
  { const cc=new THREE.Color();
    tCars.forEach((c,i)=>{ cc.setHex(tColor[i%tColor.length]);
      const pal = c.van ? [0xf2f4f7,0xb9bfc9,0x1d4f9c,0xd8b02a,0x2f6b45,0xd8232f] : tColor;
      cc.setHex(pal[Math.floor(hash(i*3.7)*pal.length)%pal.length]);
      if(c.van) tVanI.setColorAt(c.slot,cc); else tSedanI.setColorAt(c.slot,cc); }); }
  if(tSedanI.instanceColor) tSedanI.instanceColor.needsUpdate=true;
  if(tVanI.instanceColor) tVanI.instanceColor.needsUpdate=true;

  const pBodyColors=[0xd8232f,0xf2f4f7,0xb9bfc9,0x1d4f9c,0x14161a,0x8f1d22,0x2f6b45,0xd8b02a];
  const colliders=[];

  /* ---------- helpers ---------- */
  const _m=new THREE.Matrix4(), _q=new THREE.Quaternion(), _v=new THREE.Vector3(), _s=new THREE.Vector3(), _c=new THREE.Color();
  const UP=new THREE.Vector3(0,1,0);

  function segMatrix(i,out,x,y,z,ry,sx,sy,sz){
    _q.setFromAxisAngle(UP,ry);
    out.compose(_v.set(x,y,z), _q, _s.set(sx,sy,sz));
    return out;
  }

  /* build the whole visible window starting at node index `start` */
  let startIdx=null;
  function rebuild(start){
    startIdx=start;
    colliders.length=0;
    // clear last window's parked cars so none linger
    if(modelMeshes.length===NM){
      for(const mm of modelMeshes) if(mm){ for(let k=0;k<parkSlots;k++) hideSlot(mm.mesh, movSlots+k); mm.mesh.instanceMatrix.needsUpdate=true; }
      for(const im of sportMeshes){ for(let k=0;k<parkSlots;k++) hideSlot(im, movSlots+k); im.instanceMatrix.needsUpdate=true; }
    }
    let bi=0, ri=0, li=0, ti=0, pi=0, ki=0, gi=0, si=0, qi=0, wi=0;
    const bcount=new Array(VAR.length*2).fill(0);
    const ROOFCAP=POOL*12;
    const colPos=glowGeo.attributes.position;

    for(let s=0;s<POOL;s++){
      const ni=start+s;
      while(nodes.length<=ni+1) pushNode();
      const a=nodes[ni], b=nodes[ni+1];
      const mx=(a.x+b.x)/2, mz=(a.z+b.z)/2, ry=a.h;

      // road
      _q.setFromAxisAngle(UP,ry);
      _m.compose(_v.set(mx,0.01,mz), _q, _s.set(1,1,1));
      roadI.setMatrixAt(s,_m);

      // kerbs + sidewalk strips
      const nx=Math.cos(ry), nz=-Math.sin(ry);          // right vector
      for(const side of [-1,1]){
        const KW=7.0;                                  // kerb + full pavement, so no sky shows between road and buildings
        const kx=mx+nx*side*(ROAD_W/2+KW/2), kz=mz+nz*side*(ROAD_W/2+KW/2);
        segMatrix(ki,_m,kx,0.14,kz,ry,KW,0.30,SEG_LEN*1.02);
        kerbI.setMatrixAt(ki++,_m);
      }

      // buildings, two per side
      for(const side of [-1,1]){
        for(let k=0;k<2;k++){
          const hk=ni*11+(side>0?5:0)+k*3;
          const vi=Math.floor(hash2(hk,7)*VAR.length)%VAR.length;
          const v=VAR[vi];
          const jitter=0.78+hash2(ni*13+k,3)*0.42;
          const jitterH=0.55+hash2(ni*17+k*5,19)*1.15;   // wide height spread so the skyline steps
          const bw=v.w*jitter, bh=v.h*jitterH, bd=v.d*jitter;
          const vsel = hash2(ni*31+k*7+ (side>0?13:0), 23) < 0.5 ? 0 : 1;   // two façade variants per kind
          const mi = vi*2+vsel;
          const tint = v.tint;

          /* ---- massing template: 0 plain block, 1 podium + tower, 2 stepped tower, 3 wide low slab ---- */
          const tpl = Math.floor(hash2(hk,53)*4);
          let podH=0, podW=0, podD=0, mainH=bh, mainW=bw, mainD=bd, mainY=bh/2+0.3;
          let tierH=0, tierW=0, tierD=0;
          if(tpl===1){
            podH=Math.min(10, Math.max(4.5, bh*0.16)); podW=bw*1.34; podD=bd*1.28;
            mainH=Math.max(6, bh-podH); mainY=podH+mainH/2+0.3;
          } else if(tpl===2 && bh>40){
            tierH=bh*0.28; mainH=bh-tierH; mainY=mainH/2+0.3; tierW=bw*0.70; tierD=bd*0.72;
          } else if(tpl===3){
            mainW=bw*1.30; mainD=bd*0.82; mainH=bh*0.66; mainY=mainH/2+0.3;
          }
          // the widest mass sets the lateral half-extent, so nothing overhangs the pavement
          const halfW=Math.max(bw,podW,mainW)/2;
          const along=(k===0? -SEG_LEN*0.26 : SEG_LEN*0.24) + (hash2(ni+k,9)-0.5)*3;
          const off=ROAD_W/2 + 5.5 + halfW + hash2(ni+k,11)*3.0;
          const bx=mx + Math.sin(ry)*along + nx*side*off;
          const bz=mz + Math.cos(ry)*along + nz*side*off;
          const putBox=(X,Y,Z,SX,SY,SZ,shade)=>{
            segMatrix(bi,_m,X,Y,Z,ry,SX,SY,SZ);
            const slot=bcount[mi]++;
            if(slot<POOL){
              bldMeshes[mi].setMatrixAt(slot,_m);
              _c.setHex(tint).offsetHSL(0,0,shade);
              bldMeshes[mi].setColorAt(slot,_c);
            }
            bi++;
          };
          putBox(bx,mainY,bz,mainW,mainH,mainD,(hash2(ni+k,21)-0.5)*0.14);
          if(podH>0) putBox(bx,podH/2+0.3,bz,podW,podH,podD,-0.04);
          if(tierH>0) putBox(bx,mainH+0.3+tierH/2,bz,tierW,tierH,tierD,0.03);

          // collider covers the widest footprint
          colliders.push({x:bx,z:bz,hx:halfW,hz:Math.max(bd,podD,mainD)/2,ry});

          const topY=mainH+0.3+tierH;
          const topW=tierH>0?tierW:mainW, topD=tierH>0?tierD:mainD;
          const putRoof=(X,Y,Z,SX,SY,SZ,col)=>{
            if(ri>=ROOFCAP) return;
            segMatrix(ri,_m,X,Y,Z,ry,SX,SY,SZ);
            roofI.setMatrixAt(ri,_m);
            _c.setHex(col); roofI.setColorAt(ri,_c);
            ri++;
          };
          // parapet slab capping the roof
          putRoof(bx,topY+0.26,bz, topW*1.06,0.52,topD*1.06, 0x3a3f47);
          // rooftop clutter: water tanks, plant rooms, stair bulkheads, masts
          const dh=hash2(hk,61);
          if(dh<0.42){
            const tw=1.5+hash2(hk,63)*0.9;
            putRoof(bx+(hash2(hk,65)-0.5)*topW*0.42, topY+0.52+tw*0.75, bz+(hash2(hk,67)-0.5)*topD*0.42, tw,tw*1.5,tw, 0x9fa6ad);
            if(hash2(hk,69)>0.5) putRoof(bx+(hash2(hk,71)-0.5)*topW*0.5, topY+0.52+0.9, bz+(hash2(hk,73)-0.5)*topD*0.5, tw*0.9,1.8,tw*0.9, 0x8d949b);
          } else if(dh<0.68){
            for(let a=0;a<2;a++){
              const aw=1.3+hash2(hk+a,75)*1.6, ah=1.1+hash2(hk+a,77)*1.4;
              putRoof(bx+(hash2(hk+a,79)-0.5)*topW*0.55, topY+0.52+ah/2, bz+(hash2(hk+a,81)-0.5)*topD*0.55, aw,ah,aw*0.8, 0x5d646c);
            }
          } else if(dh<0.88){
            putRoof(bx+(hash2(hk,83)-0.5)*topW*0.3, topY+0.52+1.6, bz+(hash2(hk,85)-0.5)*topD*0.3, 3.2,3.2,3.0, 0x4a5058);
            putRoof(bx, topY+0.52+6.4, bz, 0.22,9,0.22, 0x2b2f36);
          } else {
            putRoof(bx, topY+0.52+2.2, bz, topW*0.5,4.4,topD*0.5, 0x3c424a);
          }
        }
      }

      // crosswalk every 6 segments: stripes running across the carriageway
      if(s%3===0){
        const ux2=Math.sin(ry), uz2=Math.cos(ry);
        const cx=mx-ux2*SEG_LEN*0.40, cz=mz-uz2*SEG_LEN*0.40;
        const n=6;
        for(let k=0;k<n && si<POOL*6;k++){
          const lat=-ROAD_W/2+(k+0.5)*(ROAD_W/n);
          segMatrix(si++,_m, cx+nx*lat, 0.04, cz+nz*lat, ry, (ROAD_W/n)*0.55, 0.03, 3.4);
          stripeI.setMatrixAt(si-1,_m);
        }
      }
      // kerbside props: bins, sign posts and a lit kiosk, alternating sides
      if(s%3===2){
        for(const side of [-1,1]){
          if(qi>=POOL*4) break;
          const kind=Math.floor(hash2(ni*23+side,17)*3);
          const ux2=Math.sin(ry), uz2=Math.cos(ry);
          const along=(hash2(ni+side,29)-0.5)*SEG_LEN*0.5;
          const lat=(ROAD_W/2+2.1+hash2(ni*3+side,31)*1.4)*side;
          const bx2=mx+nx*lat+ux2*along, bz2=mz+nz*lat+uz2*along;
          if(kind===0){
            segMatrix(qi++,_m, bx2,0.45,bz2, ry, 0.48,0.9,0.48);
            propI.setMatrixAt(qi-1,_m); _c.setHex(0x2f3a34); propI.setColorAt(qi-1,_c);
          } else if(kind===1){
            segMatrix(qi++,_m, bx2,1.6,bz2, ry, 0.14,3.2,0.14);
            propI.setMatrixAt(qi-1,_m); _c.setHex(0x6a7078); propI.setColorAt(qi-1,_c);
            if(qi<POOL*4){
              segMatrix(qi++,_m, bx2,2.9,bz2, ry, 0.10,0.9,1.5);
              propI.setMatrixAt(qi-1,_m); _c.setHex(0x1f4f8f); propI.setColorAt(qi-1,_c);
            }
          } else {
            segMatrix(qi++,_m, bx2,0.95,bz2, ry, 1.7,1.9,1.2);
            propI.setMatrixAt(qi-1,_m); _c.setHex(0x8a6a3a); propI.setColorAt(qi-1,_c);
          }
        }
      }

      // street lamps every other segment, alternating sides
      if(s%2===0){
        const side=(Math.floor(ni/2)%2===0)?1:-1;
        const lx=mx+nx*side*(ROAD_W/2+0.7), lz=mz+nz*side*(ROAD_W/2+0.7);
        if(li<POOL*2){
          segMatrix(li,_m,lx,3.9,lz,ry,1,1,1); lampI.setMatrixAt(li,_m);
          segMatrix(li,_m,lx-0.9*side*Math.cos(ry),0.07,lz+0.9*side*Math.sin(ry),0,1,1,1);
          lampPoolI.setMatrixAt(li++,_m);
        }
        if(gi<POOL*2){ colPos.setXYZ(gi, lx, 7.4, lz); gi++; }
      }
      // trees
      if(s%3===1){
        const side=(ni%2===0)?-1:1;
        const tx=mx+nx*side*(ROAD_W/2+2.6), tz=mz+nz*side*(ROAD_W/2+2.6);
        if(ti<POOL*2){
          segMatrix(ti,_m,tx,2.2,tz,ry,1,1,1); trunkI.setMatrixAt(ti++,_m);
          const sc=0.85+hash2(ni,41)*0.5;
          segMatrix(ti,_m,tx,5.2,tz,ry,sc,sc*1.15,sc); leafI.setMatrixAt(ti,_m);
          _c.setHex(hash2(ni,43)>0.5?0x2f6f3c:0x265c33); leafI.setColorAt(ti++,_c);
          if(ti<POOL*2){
            segMatrix(ti,_m,tx+0.55,6.5,tz-0.45,ry,sc*0.60,sc*0.58,sc*0.60); leafI.setMatrixAt(ti,_m);
            _c.setHex(0x357a44); leafI.setColorAt(ti++,_c);
          }
        }
      }
      // parked car
      if(s%4===2 && pi<POOL*2){
        const side=(ni%3===0)?-1:1;
        const px=mx+nx*side*(ROAD_W/2-2.6), pz=mz+nz*side*(ROAD_W/2-2.6);
        if(modelMeshes.length===NM){
          const mm=modelMeshes[pi%NM];
          if(mm && Math.floor(pi/NM)<parkSlots){
            segMatrix(movSlots+Math.floor(pi/NM), _m, px,0,pz,ry,1,1,1);
            mm.mesh.setMatrixAt(movSlots+Math.floor(pi/NM), _m);
            mm.mesh.instanceMatrix.needsUpdate=true;
          }
        } else {
          segMatrix(pi,_m,px,0,pz,ry,1,1,1); pBodyI.setMatrixAt(pi,_m);
          segMatrix(pi,_m,px,0,pz,ry,1,1,1); pCabI.setMatrixAt(pi,_m);
          _c.setHex(pBodyColors[Math.floor(hash2(ni,51)*pBodyColors.length)%pBodyColors.length]);
          pBodyI.setColorAt(pi,_c);
        }
        pi++;
      }
    }
    // hide unused instances far away
    for(let i=li;i<POOL*2;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), lampI.setMatrixAt(i,_m), lampPoolI.setMatrixAt(i,_m);
    for(let i=ti;i<POOL*2;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), trunkI.setMatrixAt(i,_m), leafI.setMatrixAt(i,_m);
    for(let i=pi;i<POOL*2;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), pBodyI.setMatrixAt(i,_m), pCabI.setMatrixAt(i,_m);
    for(let i=ri;i<POOL*12;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), roofI.setMatrixAt(i,_m);
    for(let i=gi;i<POOL*2;i++) colPos.setXYZ(i,0,-9999,0);
    for(let i=si;i<POOL*6;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), stripeI.setMatrixAt(i,_m);
    for(let i=qi;i<POOL*4;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), propI.setMatrixAt(i,_m);

    roadI.instanceMatrix.needsUpdate=true;
    kerbI.instanceMatrix.needsUpdate=true;
    roofI.instanceMatrix.needsUpdate=true; if(roofI.instanceColor) roofI.instanceColor.needsUpdate=true;
    lampI.instanceMatrix.needsUpdate=true; lampPoolI.instanceMatrix.needsUpdate=true;
    trunkI.instanceMatrix.needsUpdate=true;
    leafI.instanceMatrix.needsUpdate=true; if(leafI.instanceColor) leafI.instanceColor.needsUpdate=true;
    pBodyI.instanceMatrix.needsUpdate=true;
    pCabI.instanceMatrix.needsUpdate=true;
    if(pBodyI.instanceColor) pBodyI.instanceColor.needsUpdate=true;
    glowGeo.attributes.position.needsUpdate=true;
    stripeI.instanceMatrix.needsUpdate=true;
    propI.instanceMatrix.needsUpdate=true;
    if(propI.instanceColor) propI.instanceColor.needsUpdate=true;
    for(const m of bldMeshes) m.instanceMatrix.needsUpdate=true;
    bldMeshes.forEach(m=>{ if(m.instanceColor) m.instanceColor.needsUpdate=true; });
  }

  /* ---------- nearest node ---------- */
  let lastIdx=0;
  function nearestIndex(x,z){
    let best=lastIdx, bestD=Infinity;
    const lo=Math.max(0,lastIdx-14), hi=Math.min(nodes.length-2,lastIdx+18);
    for(let i=lo;i<=hi;i++){
      const d=(nodes[i].x-x)**2+(nodes[i].z-z)**2;
      if(d<bestD){ bestD=d; best=i; }
    }
    lastIdx=best;
    return best;
  }

  function updateTraffic(dt, player){
    if(startIdx===null) return;
    for(let i=0;i<tCars.length;i++){
      const c=tCars[i];
      // ease off when the player is right in front of us
      let target=c.speed;
      if(player){
        const i0=Math.min(POOL-2, Math.max(0, Math.floor(c.f)));
        const a=nodes[startIdx+i0], b=nodes[startIdx+i0+1];
        if(a&&b){
          const px=player.x-a.x, pz=player.z-a.z;
          const along=(px*Math.sin(a.h)+pz*Math.cos(a.h))*c.dir;
          const side=Math.abs(px*Math.cos(a.h)-pz*Math.sin(a.h)-c.lane);
          if(along>2 && along<16 && side<3.0) target=0;
        }
      }
      c.cur += (target-c.cur)*Math.min(1,dt*3.5);
      c.f += c.dir*c.cur*dt/SEG_LEN;
      if(c.f>24) c.f=1.5;
      if(c.f<1.5) c.f=23.5;
      const i0=Math.min(POOL-2, Math.max(0, Math.floor(c.f)));
      const a=nodes[startIdx+i0], b=nodes[startIdx+i0+1];
      if(!a||!b) continue;
      const fr=c.f-i0;
      const x=a.x+(b.x-a.x)*fr, z=a.z+(b.z-a.z)*fr;
      const h=a.h+(b.h-a.h)*fr + (c.dir>0?0:Math.PI);
      const nx=Math.cos(a.h), nz=-Math.sin(a.h);
      const px=x+nx*c.lane, pz=z+nz*c.lane;
      _q.setFromAxisAngle(UP,h);
      _m.compose(_v.set(px,0,pz),_q,_s.set(1,1,1));
      if(modelMeshes.length===NM && i===SPORT_SLOT_CAR && sportMeshes.length){
        for(const im of sportMeshes){ im.setMatrixAt(0,_m); im.instanceMatrix.needsUpdate=true; }
        sportPos.x=px; sportPos.z=pz; sportPos.h=h; sportPos.on=true;
      } else if(modelMeshes.length===NM){
        const mm=modelMeshes[i%NM]; if(mm) mm.mesh.setMatrixAt(Math.floor(i/NM), _m);
      } else {
        if(c.van) tVanI.setMatrixAt(c.slot,_m); else tSedanI.setMatrixAt(c.slot,_m);
        tTyreI.setMatrixAt(i,_m);
        tRimI.setMatrixAt(i,_m);
      }
      // contact shadow under this car
      _q.setFromAxisAngle(UP,h);
      _m.compose(_v.set(px,0.02,pz),_q,_s.set(2.5,1,5.6));
      tShadowI.setMatrixAt(i,_m);
      tp[i].x=px; tp[i].z=pz;
    }
    tShadowI.instanceMatrix.needsUpdate=true;
    if(modelMeshes.length===NM){ for(const mm of modelMeshes) if(mm) mm.mesh.instanceMatrix.needsUpdate=true; }
    else {
      tSedanI.instanceMatrix.needsUpdate=true;
      tVanI.instanceMatrix.needsUpdate=true;
      tTyreI.instanceMatrix.needsUpdate=true;
      tRimI.instanceMatrix.needsUpdate=true;
    }
  }

  function update(pos, dt){
    const idx=nearestIndex(pos.x,pos.z);
    const start=Math.max(0, idx-HALF_POOL+6);
    if(start!==startIdx) rebuild(start);
    if(dt) updateTraffic(dt, pos);
  }

  /* nearest point on the road: check the segment before and after the nearest node,
     otherwise a car sitting mid-segment can be measured against the node ahead of it
     and look "off road" when it is dead centre in its lane */
  function projectToRoad(x,z){
    const i0=nearestIndex(x,z);
    let best=null;
    for(let i=Math.max(0,i0-1); i<=Math.min(nodes.length-2, i0); i++){
      const a=nodes[i], b=nodes[i+1];
      const vx=b.x-a.x, vz=b.z-a.z;
      const t=Math.max(0,Math.min(1, ((x-a.x)*vx+(z-a.z)*vz)/(vx*vx+vz*vz||1)));
      const px=a.x+vx*t, pz=a.z+vz*t;
      const d=Math.hypot(x-px, z-pz);
      if(!best || d<best.d) best={x:px, z:pz, h:a.h+(b.h-a.h)*t, i, d};
    }
    return best;
  }

  function distanceToRoad(x,z){
    const p=projectToRoad(x,z);
    return p ? p.d : 0;
  }

  rebuild(0);

  function ensureNodes(n){ while(nodes.length<n) pushNode(); }

  return {
    group, nodes, colliders, update, distanceToRoad, projectToRoad, nearestIndex, ensureNodes, trafficPositions: tp,
    get nodeCount(){ return nodes.length; },
    sportPos,
    spawn(){ const n=nodes[2]; return {x:n.x, z:n.z, h:n.h}; }
  };
}

/* =========================================================
   race gates on the endless road
   ========================================================= */
export const STAGE_DEFS=[
  { id:1, name:'كورنيش النيل', gates:5, desc:'5 بوابات — طريق مفتوح' },
  { id:2, name:'وسط البلد',   gates:8, desc:'8 بوابات — لفات أسرع' },
  { id:3, name:'الدائري الكبير', gates:12, desc:'12 بوابة — تحدي طويل' },
];

export function makeGate(){
  const g=new THREE.Group();
  const mat=new THREE.MeshStandardMaterial({color:0x0b1020,emissive:0x2f6fff,emissiveIntensity:1.8,roughness:.4,metalness:.3});
  const postGeo=new THREE.BoxGeometry(0.7,9,0.7);
  const l=new THREE.Mesh(postGeo,mat); l.position.set(-ROAD_W*0.45,4.5,0);
  const r=new THREE.Mesh(postGeo,mat); r.position.set(ROAD_W*0.45,4.5,0);
  const top=new THREE.Mesh(new THREE.BoxGeometry(ROAD_W*0.92,0.7,0.7),mat); top.position.set(0,9,0);
  const beamMat=new THREE.MeshBasicMaterial({color:0x66aaff,transparent:true,opacity:0.18,side:THREE.DoubleSide,depthWrite:false});
  const beam=new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W*0.9,8.6),beamMat); beam.position.set(0,4.6,0);
  g.add(l,r,top,beam);
  g.userData.mat=mat; g.userData.beam=beamMat;
  return g;
}
