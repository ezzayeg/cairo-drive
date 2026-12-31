import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';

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
  const c=cv(256,512), g=c.getContext('2d');
  g.fillStyle='#191b20'; g.fillRect(0,0,256,512);
  for(let i=0;i<9000;i++){ const x=Math.random()*256,y=Math.random()*512,a=Math.random()*0.05;
    g.fillStyle=a<0.02?'rgba(255,255,255,'+a+')':'rgba(0,0,0,'+(a*1.7)+')'; g.fillRect(x,y,1.5,1.5); }
  for(let i=0;i<30;i++){ g.fillStyle='rgba(150,170,210,0.03)'; g.fillRect(Math.random()*256,0,Math.random()*9+2,512); }
  // lane dashes (two lanes each way)
  g.fillStyle='rgba(245,240,225,.85)';
  for(let y=0;y<512;y+=110) g.fillRect(125,y,6,60);
  g.fillStyle='rgba(240,238,228,.55)';
  g.fillRect(9,0,4,512); g.fillRect(243,0,4,512);
  g.fillStyle='rgba(240,238,228,.28)';
  g.fillRect(74,0,3,512); g.fillRect(179,0,3,512);
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4; t.colorSpace=THREE.SRGBColorSpace;
  return t;
}

/* realistic-ish facades: window grid, sills, balconies, lit rooms */
function facadeTexture(kind, seed){
  const r=(n)=>hash2(seed,n);
  const W=512, H=1024;
  const c=cv(W,H), g=c.getContext('2d');
  const e=cv(W,H), ge=e.getContext('2d');
  ge.fillStyle='#000'; ge.fillRect(0,0,W,H);

  let base='#3a3d44', cols=6, rows=22, winW=0.56, winH=0.52, litChance=0.34, shopRow=true;
  if(kind===1){ base='#2b3038'; cols=7; rows=26; winW=0.72; winH=0.58; litChance=0.42; shopRow=true; } // office tower
  if(kind===2){ base='#4a4038'; cols=5; rows=14; winW=0.50; winH=0.46; litChance=0.30; shopRow=true; } // old block
  if(kind===3){ base='#33383f'; cols=8; rows=30; winW=0.80; winH=0.62; litChance=0.5; shopRow=false; } // glass tower

  g.fillStyle=base; g.fillRect(0,0,W,H);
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
      // frame
      g.fillStyle='rgba(0,0,0,0.35)'; g.fillRect(px-2,py-2,ww+4,wh+4);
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
      // sill
      g.fillStyle='rgba(255,255,255,0.10)'; g.fillRect(px-3,py+wh+1,ww+6,2.5);
    }
    // floor band / balcony
    if(kind!==3 && r(y*17)>0.45){
      g.fillStyle='rgba(0,0,0,0.22)'; g.fillRect(0,y*ch+ch-3,W,3);
      g.fillStyle='rgba(255,255,255,0.06)'; g.fillRect(0,y*ch+ch,W,2);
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
  const roadMat=new THREE.MeshStandardMaterial({map:rt,roughness:.33,metalness:.3,envMapIntensity:1.15});
  const roadI=new THREE.InstancedMesh(roadGeo, roadMat, POOL);

  const boxGeo=new THREE.BoxGeometry(1,1,1);
  const kerbMat=new THREE.MeshStandardMaterial({color:0x3d414a,roughness:.85});
  const kerbI=new THREE.InstancedMesh(boxGeo, kerbMat, POOL*2);

  // building variants
  const VAR=[
    {kind:0, w:20, h:34, d:18, tint:0x8f8b84},
    {kind:1, w:22, h:58, d:20, tint:0x7d8898},
    {kind:2, w:18, h:22, d:16, tint:0x9c8b78},
    {kind:3, w:24, h:82, d:22, tint:0x8fa4c0},
  ];
  const bldMeshes=VAR.map((v,i)=>{
    const tex=facadeTexture(v.kind, 1000+i*37);
    const mat=new THREE.MeshStandardMaterial({
      map:tex.map, emissiveMap:tex.em, emissive:0xffffff, emissiveIntensity:1.05,
      roughness: v.kind===3? .25 : .78, metalness: v.kind===3? .55 : .12,
      envMapIntensity: v.kind===3? 1.2 : .5, color:v.tint
    });
    const m=new THREE.InstancedMesh(boxGeo, mat, POOL*2);
    m.frustumCulled=false;
    return m;
  });
  // rooftop clutter + setbacks share one instanced box
  const roofMat=new THREE.MeshStandardMaterial({color:0x2a2d34,roughness:.9});
  const roofI=new THREE.InstancedMesh(boxGeo, roofMat, POOL*4);

  // lamps + trees + parked cars
  const lampPole=new THREE.BoxGeometry(0.20,7.4,0.20);
  const lampMat=new THREE.MeshStandardMaterial({color:0x24282f,roughness:.6,metalness:.7});
  const lampI=new THREE.InstancedMesh(lampPole, lampMat, POOL*2);
  const treeTrunk=new THREE.CylinderGeometry(0.26,0.34,4.0,6);
  const trunkMat=new THREE.MeshStandardMaterial({color:0x3a2a1c,roughness:.95});
  const trunkI=new THREE.InstancedMesh(treeTrunk, trunkMat, POOL*2);
  const leafGeo=new THREE.IcosahedronGeometry(2.4,1);
  const leafMat=new THREE.MeshStandardMaterial({color:0x235c33,roughness:.9,flatShading:true});
  const leafI=new THREE.InstancedMesh(leafGeo, leafMat, POOL*2);

  // one traffic car = body+cabin (coloured) and wheels (dark), two draw calls total
  function trafficGeo(){
    const parts=[];
    const lower=new THREE.BoxGeometry(1.84,0.56,4.24); lower.translate(0,0.62,0);
    const nose =new THREE.BoxGeometry(1.72,0.26,1.10); nose.translate(0,0.45,1.55);
    const tail =new THREE.BoxGeometry(1.74,0.30,0.70); tail.translate(0,0.60,-1.85);
    const cab  =new THREE.BoxGeometry(1.56,0.52,2.10); cab.translate(0,1.12,-0.20);
    const roof =new THREE.BoxGeometry(1.30,0.14,1.30); roof.translate(0,1.40,-0.30);
    parts.push(lower,nose,tail,cab,roof);
    return mergeGeometries(parts,false);
  }
  function trafficWheelGeo(){
    const parts=[];
    for(const [x,z] of [[-0.86,1.34],[0.86,1.34],[-0.86,-1.34],[0.86,-1.34]]){
      const g=new THREE.CylinderGeometry(0.33,0.33,0.24,10);
      g.rotateZ(Math.PI/2); g.translate(x,0.33,z); parts.push(g);
    }
    return mergeGeometries(parts,false);
  }
  const carBody=trafficGeo();
  const carCabin=trafficWheelGeo();
  const pBodyMat=new THREE.MeshPhysicalMaterial({roughness:.3,metalness:.55,clearcoat:1,clearcoatRoughness:.14,envMapIntensity:1.1});
  const pCabMat=new THREE.MeshPhysicalMaterial({color:0x0a0e16,roughness:.1,metalness:.9,clearcoat:1,envMapIntensity:1.3});
  const pBodyI=new THREE.InstancedMesh(carBody,pBodyMat,POOL*2);
  const pCabI=new THREE.InstancedMesh(carCabin,pCabMat,POOL*2);

  group.add(roadI,kerbI,roofI,lampI,trunkI,leafI,pBodyI,pCabI,...bldMeshes);

  // lamp glow points
  const glowGeo=new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POOL*2*3),3));
  const glowPts=new THREE.Points(glowGeo, new THREE.PointsMaterial({
    map:glowTexture(), size:8, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    color:0xffd39a, opacity:.8, sizeAttenuation:true
  }));
  glowPts.frustumCulled=false; group.add(glowPts);

  /* moving traffic */
  const TC=16;
  const tBodyI=new THREE.InstancedMesh(carBody,pBodyMat,TC);
  const tCabI=new THREE.InstancedMesh(carCabin,pCabMat,TC*4);
  tBodyI.frustumCulled=false; tCabI.frustumCulled=false;
  group.add(tBodyI,tCabI);
  const tCars=[];
  const tp=[]; for(let i=0;i<TC;i++) tp.push({x:0,z:0});
  for(let i=0;i<TC;i++){
    tCars.push({
      f: 1.5+hash(i*5.3)*22.0,
      dir: i%2===0?1:-1,
      lane: (i%2===0?1:-1)*ROAD_W*0.21,
      speed: 13+hash(i*2.1)*11,
      cur: 13
    });
  }
  const tColor=[0x1b2436,0xd6dae2,0x0d0f13,0x7e1b1b,0x2b5c44,0x8d929c,0xb99a2a,0x30364a,0xcfd3db,0x4a2b2b];
  { const cc=new THREE.Color();
    tCars.forEach((c,i)=>{ cc.setHex(tColor[i%tColor.length]); tBodyI.setColorAt(i,cc); }); }
  if(tBodyI.instanceColor) tBodyI.instanceColor.needsUpdate=true;

  const pBodyColors=[0x2b3550,0xd9dde6,0x101216,0x8b1a1a,0x2f6b45,0x9a9ea8,0xc9a227];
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
    let bi=0, ri=0, li=0, ti=0, pi=0, ki=0, gi=0;
    const bcount=[0,0,0,0];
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
        const kx=mx+nx*side*(ROAD_W/2+1.1), kz=mz+nz*side*(ROAD_W/2+1.1);
        segMatrix(ki,_m,kx,0.16,kz,ry,2.2,0.32,SEG_LEN*1.02);
        kerbI.setMatrixAt(ki++,_m);
      }

      // buildings, two per side
      for(const side of [-1,1]){
        for(let k=0;k<2;k++){
          const rv=hash2(ni*11+ (side>0?5:0) +k*3, 7);
          const vi=Math.floor(rv*VAR.length)%VAR.length;
          const v=VAR[vi];
          const jitter=0.78+hash2(ni*13+k,3)*0.42;
          const bw=v.w*jitter, bh=v.h*jitter, bd=v.d*jitter;
          const along=(k===0? -SEG_LEN*0.26 : SEG_LEN*0.24) + (hash2(ni+k,9)-0.5)*3;
          const off=ROAD_W/2 + 5.5 + bd/2 + hash2(ni+k,11)*4.0;
          const bx=mx + Math.sin(ry)*along + nx*side*off;
          const bz=mz + Math.cos(ry)*along + nz*side*off;
          segMatrix(bi,_m,bx,bh/2+0.3,bz,ry,bw,bh,bd);
          const slot=bcount[vi]++;
          if(slot<POOL*2){
            bldMeshes[vi].setMatrixAt(slot,_m);
            _c.setHex(v.tint).offsetHSL(0,0,(hash2(ni+k,21)-0.5)*0.10);
            bldMeshes[vi].setColorAt(slot,_c);
          }
          bi++;
          // collider
          colliders.push({x:bx,z:bz,hx:bw/2,hz:bd/2,ry});

          // setback / rooftop box
          if(ri<POOL*4){
            const rw=bw*(0.35+hash2(ni+k,31)*0.25), rh=2.5+hash2(ni+k,33)*4;
            segMatrix(ri,_m,bx+(hash2(ni+k,35)-0.5)*2, bh+0.3+rh/2, bz+(hash2(ni+k,37)-0.5)*2, ry, rw, rh, rw*0.9);
            roofI.setMatrixAt(ri++,_m);
          }
        }
      }

      // street lamps every other segment, alternating sides
      if(s%2===0){
        const side=(Math.floor(ni/2)%2===0)?1:-1;
        const lx=mx+nx*side*(ROAD_W/2+0.7), lz=mz+nz*side*(ROAD_W/2+0.7);
        if(li<POOL*2){ segMatrix(li,_m,lx,3.9,lz,ry,1,1,1); lampI.setMatrixAt(li++,_m); }
        if(gi<POOL*2){ colPos.setXYZ(gi, lx, 7.6, lz); gi++; }
      }
      // trees
      if(s%3===1){
        const side=(ni%2===0)?-1:1;
        const tx=mx+nx*side*(ROAD_W/2+2.6), tz=mz+nz*side*(ROAD_W/2+2.6);
        if(ti<POOL*2){
          segMatrix(ti,_m,tx,2.2,tz,ry,1,1,1); trunkI.setMatrixAt(ti++,_m);
          const sc=0.85+hash2(ni,41)*0.5;
          segMatrix(ti,_m,tx,5.2,tz,ry,sc,sc*1.15,sc); leafI.setMatrixAt(ti++,_m);
        }
      }
      // parked car
      if(s%4===2 && pi<POOL*2){
        const side=(ni%3===0)?-1:1;
        const px=mx+nx*side*(ROAD_W/2-2.6), pz=mz+nz*side*(ROAD_W/2-2.6);
        segMatrix(pi,_m,px,0.70,pz,ry,1,1,1); pBodyI.setMatrixAt(pi,_m);
        segMatrix(pi,_m,px,1.36,pz,ry,1,1,1); pCabI.setMatrixAt(pi,_m);
        _c.setHex(pBodyColors[Math.floor(hash2(ni,51)*pBodyColors.length)%pBodyColors.length]);
        pBodyI.setColorAt(pi,_c);
        pi++;
      }
    }
    // hide unused instances far away
    for(let i=li;i<POOL*2;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), lampI.setMatrixAt(i,_m);
    for(let i=ti;i<POOL*2;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), trunkI.setMatrixAt(i,_m), leafI.setMatrixAt(i,_m);
    for(let i=pi;i<POOL*2;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), pBodyI.setMatrixAt(i,_m), pCabI.setMatrixAt(i,_m);
    for(let i=ri;i<POOL*4;i++) segMatrix(i,_m,0,-9999,0,0,0.001,0.001,0.001), roofI.setMatrixAt(i,_m);
    for(let i=gi;i<POOL*2;i++) colPos.setXYZ(i,0,-9999,0);

    roadI.instanceMatrix.needsUpdate=true;
    kerbI.instanceMatrix.needsUpdate=true;
    roofI.instanceMatrix.needsUpdate=true;
    lampI.instanceMatrix.needsUpdate=true;
    trunkI.instanceMatrix.needsUpdate=true;
    leafI.instanceMatrix.needsUpdate=true;
    pBodyI.instanceMatrix.needsUpdate=true;
    pCabI.instanceMatrix.needsUpdate=true;
    if(pBodyI.instanceColor) pBodyI.instanceColor.needsUpdate=true;
    glowGeo.attributes.position.needsUpdate=true;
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
      _m.compose(_v.set(px,0,pz),_q,_s.set(1,1,1)); tBodyI.setMatrixAt(i,_m);
      _m.compose(_v.set(px,0,pz),_q,_s.set(1,1,1)); tCabI.setMatrixAt(i,_m);
      tp[i].x=px; tp[i].z=pz;
    }
    tBodyI.instanceMatrix.needsUpdate=true;
    tCabI.instanceMatrix.needsUpdate=true;
  }

  function update(pos, dt){
    const idx=nearestIndex(pos.x,pos.z);
    const start=Math.max(0, idx-HALF_POOL+6);
    if(start!==startIdx) rebuild(start);
    if(dt) updateTraffic(dt, pos);
  }

  function distanceToRoad(x,z){
    const i=nearestIndex(x,z);
    const a=nodes[i], b=nodes[Math.min(i+1,nodes.length-1)];
    const vx=b.x-a.x, vz=b.z-a.z;
    const t=Math.max(0,Math.min(1, ((x-a.x)*vx+(z-a.z)*vz)/(vx*vx+vz*vz||1)));
    const px=a.x+vx*t, pz=a.z+vz*t;
    return Math.hypot(x-px, z-pz);
  }

  rebuild(0);

  function ensureNodes(n){ while(nodes.length<n) pushNode(); }

  return {
    group, nodes, colliders, update, distanceToRoad, nearestIndex, ensureNodes, trafficPositions: tp,
    get nodeCount(){ return nodes.length; },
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
