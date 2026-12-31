import * as THREE from '../vendor/three.module.min.js';

/* ================= helpers ================= */
function rng(seed){ let a=seed>>>0; return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }

function cv(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; }

/* ================= textures ================= */
function roadTexture(){
  const c=cv(256,256), g=c.getContext('2d');
  g.fillStyle='#191b20'; g.fillRect(0,0,256,256);
  for(let i=0;i<5200;i++){ const x=Math.random()*256,y=Math.random()*256,a=Math.random()*0.055;
    g.fillStyle= a<0.02?'rgba(255,255,255,'+a+')':'rgba(0,0,0,'+(a*1.6)+')'; g.fillRect(x,y,1.4,1.4); }
  // subtle wet sheen streaks
  for(let i=0;i<26;i++){ g.fillStyle='rgba(150,170,210,0.03)'; g.fillRect(Math.random()*256,0,Math.random()*10+2,256); }
  // centre dashed line
  g.fillStyle='rgba(245,240,225,.88)';
  for(let y=0;y<256;y+=72) g.fillRect(125,y,6,40);
  // outer solid lines
  g.fillStyle='rgba(240,238,228,.5)';
  g.fillRect(9,0,4,256); g.fillRect(243,0,4,256);
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.anisotropy=4; t.colorSpace=THREE.SRGBColorSpace; return t;
}

function pavementTexture(){
  const c=cv(128,128), g=c.getContext('2d');
  g.fillStyle='#2b2d33'; g.fillRect(0,0,128,128);
  g.strokeStyle='rgba(0,0,0,.35)'; g.lineWidth=2;
  for(let i=0;i<=128;i+=32){ g.beginPath(); g.moveTo(i,0); g.lineTo(i,128); g.stroke();
    g.beginPath(); g.moveTo(0,i); g.lineTo(128,i); g.stroke(); }
  for(let i=0;i<900;i++){ g.fillStyle='rgba(255,255,255,'+Math.random()*0.05+')'; g.fillRect(Math.random()*128,Math.random()*128,1.5,1.5); }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.colorSpace=THREE.SRGBColorSpace; return t;
}

// facade colour + emissive windows
function facadeTextures(cols,rows,seed,tint){
  const r=rng(seed);
  const W=64*cols/2, H=64*rows/2;
  const c=cv(W,H), g=c.getContext('2d');
  const e=cv(W,H), ge=e.getContext('2d');
  ge.fillStyle='#000'; ge.fillRect(0,0,W,H);
  g.fillStyle=tint; g.fillRect(0,0,W,H);
  // concrete noise
  for(let i=0;i<2200;i++){ g.fillStyle='rgba(255,255,255,'+r()*0.05+')'; g.fillRect(r()*W,r()*H,2,2); }
  const cw=W/cols, ch=H/rows;
  for(let y=0;y<rows;y++) for(let x=0;x<cols;x++){
    const pad=cw*0.18, padt=ch*0.22;
    const lit=r()<0.42;
    g.fillStyle= lit ? 'rgba(255,214,150,0.95)' : 'rgba(20,24,34,0.95)';
    g.fillRect(x*cw+pad, y*ch+padt, cw-pad*2, ch-padt*2.1);
    if(lit){ ge.fillStyle= r()<0.35?'rgba(255,196,120,0.9)':'rgba(255,228,180,0.75)';
      ge.fillRect(x*cw+pad, y*ch+padt, cw-pad*2, ch-padt*2.1); }
    else { ge.fillStyle='rgba(30,50,90,0.10)'; ge.fillRect(x*cw+pad, y*ch+padt, cw-pad*2, ch-padt*2.1); }
  }
  const map=new THREE.CanvasTexture(c); map.colorSpace=THREE.SRGBColorSpace;
  const em=new THREE.CanvasTexture(e); em.colorSpace=THREE.SRGBColorSpace;
  for(const t of [map,em]){ t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=2; }
  return {map,em};
}

function glowTexture(){
  const c=cv(64,64), g=c.getContext('2d');
  const gr=g.createRadialGradient(32,32,0,32,32,32);
  gr.addColorStop(0,'rgba(255,230,170,1)'); gr.addColorStop(.35,'rgba(255,190,110,.55)');
  gr.addColorStop(1,'rgba(255,150,60,0)');
  g.fillStyle=gr; g.fillRect(0,0,64,64);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}

export function shadowTexture(){
  const c=cv(128,128), g=c.getContext('2d');
  const gr=g.createRadialGradient(64,64,4,64,64,62);
  gr.addColorStop(0,'rgba(0,0,0,.62)'); gr.addColorStop(.55,'rgba(0,0,0,.32)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(c);
}

/* ================= city ================= */
export const PITCH = 72;       // spacing between road centres
export const ROAD_W = 20;      // road width
export const GRID = 4;         // roads from -GRID..GRID
export const CITY_HALF = GRID*PITCH + PITCH*0.6;

export function buildCity(scene){
  const group=new THREE.Group(); scene.add(group);
  const colliders=[];   // {x0,x1,z0,z1}
  const rand=rng(20260101);

  /* ---- ground ---- */
  const groundMat=new THREE.MeshStandardMaterial({color:0x0e1014,roughness:.95,metalness:0});
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(3000,3000),groundMat);
  ground.rotation.x=-Math.PI/2; ground.position.y=-0.06; group.add(ground);

  /* ---- roads ---- */
  const rt=roadTexture();
  const roadMat=new THREE.MeshStandardMaterial({map:rt,roughness:.33,metalness:.30,envMapIntensity:1.15,color:0xffffff});
  const span=(GRID*2+2)*PITCH;
  for(let i=-GRID;i<=GRID;i++){
    const t=rt.clone(); t.needsUpdate=true; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(1,span/ROAD_W);
    const m=roadMat.clone(); m.map=t;
    // road along Z (fixed x)
    const rz=new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W,span),m);
    rz.rotation.x=-Math.PI/2; rz.position.set(i*PITCH,0.01,0); group.add(rz);
    // road along X (fixed z)
    const t2=t.clone(); t2.needsUpdate=true; t2.wrapS=t2.wrapT=THREE.RepeatWrapping; t2.repeat.set(1,span/ROAD_W);
    const m2=roadMat.clone(); m2.map=t2;
    const rx=new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W,span),m2);
    rx.rotation.x=-Math.PI/2; rx.rotation.z=Math.PI/2; rx.position.set(0,0.012,i*PITCH); group.add(rx);
  }

  /* ---- blocks: pavement + buildings ---- */
  const pav=pavementTexture();
  const pavMat=new THREE.MeshStandardMaterial({map:pav,roughness:.9,metalness:.02,color:0x9aa0aa});
  const blockSize=PITCH-ROAD_W;
  const variants=[
    {cols:5,rows:16,tint:'#232733',w:13,h:52,d:13,inst:[]},
    {cols:6,rows:12,tint:'#1e2430',w:16,h:34,d:16,inst:[]},
    {cols:4,rows:8, tint:'#2a2b31',w:18,h:18,d:18,inst:[]},
    {cols:5,rows:20,tint:'#1b2130',w:11,h:68,d:11,inst:[]},
  ];

  for(let bi=-GRID;bi<GRID;bi++) for(let bj=-GRID;bj<GRID;bj++){
    const cx=(bi+0.5)*PITCH, cz=(bj+0.5)*PITCH;
    // pavement slab
    const slab=new THREE.Mesh(new THREE.BoxGeometry(blockSize,0.34,blockSize),pavMat);
    slab.position.set(cx,0.17,cz); group.add(slab);

    // split block into 1..4 buildings
    const nx = rand()<0.45?1:(rand()<0.6?2:3);
    const nz = rand()<0.45?1:(rand()<0.6?2:3);
    const cellW=blockSize/nx, cellD=blockSize/nz;
    for(let a=0;a<nx;a++) for(let b=0;b<nz;b++){
      if(nx*nz>1 && rand()<0.18) continue;              // gaps / courtyards
      const v=variants[Math.floor(rand()*variants.length)];
      const bw=Math.min(cellW-3, v.w*(0.8+rand()*0.5));
      const bd=Math.min(cellD-3, v.d*(0.8+rand()*0.5));
      const bh=v.h*(0.7+rand()*0.75);
      const px=cx-cellW*nx/2+cellW*(a+0.5)+(rand()-0.5)*2;
      const pz=cz-cellD*nz/2+cellD*(b+0.5)+(rand()-0.5)*2;
      v.inst.push({x:px,y:0.34+bh/2,z:pz,w:bw,h:bh,d:bd,c:0.72+rand()*0.5});
      colliders.push({x0:px-bw/2,x1:px+bw/2,z0:pz-bd/2,z1:pz+bd/2,h:bh});
    }
  }

  // build instanced meshes per variant
  const boxGeo=new THREE.BoxGeometry(1,1,1);
  for(const v of variants){
    if(!v.inst.length) continue;
    const tex=facadeTextures(v.cols,v.rows,Math.floor(rand()*99999)+7,v.tint);
    const mat=new THREE.MeshStandardMaterial({
      map:tex.map, emissiveMap:tex.em, emissive:0xffd7a0, emissiveIntensity:1.15,
      roughness:.72, metalness:.22, envMapIntensity:.55, color:0xffffff
    });
    const im=new THREE.InstancedMesh(boxGeo,mat,v.inst.length);
    im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const m=new THREE.Matrix4(), col=new THREE.Color();
    v.inst.forEach((o,i)=>{
      m.makeScale(o.w,o.h,o.d); m.setPosition(o.x,o.y,o.z);
      im.setMatrixAt(i,m);
      col.setRGB(o.c*0.85,o.c*0.87,o.c*0.95); im.setColorAt(i,col);
    });
    im.instanceColor.needsUpdate=true;
    im.frustumCulled=true;
    group.add(im);
  }

  /* ---- sidewalk kerb strips along roads ---- */
  const kerbMat=new THREE.MeshStandardMaterial({color:0x3a3d45,roughness:.85});
  const kerbGeo=new THREE.BoxGeometry(1,1,1);
  const kerbs=[];
  for(let i=-GRID;i<=GRID;i++){
    for(let j=-GRID;j<GRID;j++){
      const zc=(j+0.5)*PITCH;
      kerbs.push({x:i*PITCH-ROAD_W/2-0.6,y:0.22,z:zc,sx:1.2,sz:blockSize-4});
      kerbs.push({x:i*PITCH+ROAD_W/2+0.6,y:0.22,z:zc,sx:1.2,sz:blockSize-4});
      const xc=(j+0.5)*PITCH;
      kerbs.push({x:xc,y:0.22,z:i*PITCH-ROAD_W/2-0.6,sx:blockSize-4,sz:1.2});
      kerbs.push({x:xc,y:0.22,z:i*PITCH+ROAD_W/2+0.6,sx:blockSize-4,sz:1.2});
    }
  }
  const kerbMesh=new THREE.InstancedMesh(kerbGeo,kerbMat,kerbs.length);
  { const m=new THREE.Matrix4(); kerbs.forEach((k,i)=>{ m.makeScale(k.sx,0.44,k.sz); m.setPosition(k.x,k.y,k.z); kerbMesh.setMatrixAt(i,m); }); }
  group.add(kerbMesh);

  /* ---- trees ---- */
  const trunkGeo=new THREE.CylinderGeometry(0.28,0.36,4.2,6);
  const trunkMat=new THREE.MeshStandardMaterial({color:0x3a2a1c,roughness:.95});
  const leafGeo=new THREE.IcosahedronGeometry(2.5,1);
  const leafMat=new THREE.MeshStandardMaterial({color:0x1f5b31,roughness:.9,flatShading:true});
  const trees=[];
  for(let i=-GRID;i<=GRID;i++) for(let j=-GRID;j<GRID;j++){
    const zc=(j+0.5)*PITCH;
    for(const s of [-1,1]){
      if(rand()<0.35) continue;
      trees.push({x:i*PITCH+s*(ROAD_W/2+2.2),z:zc+(rand()-0.5)*10});
    }
  }
  const trunkI=new THREE.InstancedMesh(trunkGeo,trunkMat,trees.length);
  const leafI=new THREE.InstancedMesh(leafGeo,leafMat,trees.length);
  { const m=new THREE.Matrix4();
    trees.forEach((t,i)=>{
      m.makeTranslation(t.x,2.4,t.z); trunkI.setMatrixAt(i,m);
      const s=0.8+rand()*0.5; m.makeScale(s,s*1.15,s); m.setPosition(t.x,5.4+rand()*0.6,t.z); leafI.setMatrixAt(i,m);
    }); }
  group.add(trunkI); group.add(leafI);

  /* ---- street lamps + glow points ---- */
  const poleGeo=new THREE.BoxGeometry(0.22,7,0.22);
  const poleMat=new THREE.MeshStandardMaterial({color:0x22262e,roughness:.6,metalness:.7});
  const lampPos=[];
  for(let i=-GRID;i<=GRID;i++) for(let j=-GRID;j<=GRID;j++){
    const x=i*PITCH+ROAD_W/2+1.2, z=j*PITCH-ROAD_W/2-1.2;
    lampPos.push({x,z});
  }
  const poleI=new THREE.InstancedMesh(poleGeo,poleMat,lampPos.length);
  { const m=new THREE.Matrix4(); lampPos.forEach((p,i)=>{ m.makeTranslation(p.x,3.5,p.z); poleI.setMatrixAt(i,m); }); }
  group.add(poleI);

  // glow sprites as one Points cloud
  {
    const g=new THREE.BufferGeometry();
    const pos=new Float32Array(lampPos.length*3);
    lampPos.forEach((p,i)=>{ pos[i*3]=p.x; pos[i*3+1]=7.1; pos[i*3+2]=p.z; });
    g.setAttribute('position',new THREE.BufferAttribute(pos,3));
    const mat=new THREE.PointsMaterial({map:glowTexture(),size:7,transparent:true,depthWrite:false,
      blending:THREE.AdditiveBlending,color:0xffd39a,opacity:0.85,sizeAttenuation:true});
    const pts=new THREE.Points(g,mat); group.add(pts);
  }

  /* ---- parked cars (instanced simple bodies) ---- */
  const carBody=new THREE.BoxGeometry(1.9,0.85,4.4);
  const carCabin=new THREE.BoxGeometry(1.7,0.62,2.2);
  const bodyMat=new THREE.MeshPhysicalMaterial({roughness:.28,metalness:.55,clearcoat:1,clearcoatRoughness:.12,envMapIntensity:1.1});
  const cabinMat=new THREE.MeshPhysicalMaterial({color:0x0b0f18,roughness:.08,metalness:.9,clearcoat:1,envMapIntensity:1.4});
  const parked=[];
  const carColors=[0xb8112a,0x1a2c5b,0xd9dde6,0x14161a,0x2f6b45,0x8a8f99,0xc9a227];
  for(let i=-GRID;i<=GRID;i++) for(let j=-GRID;j<GRID;j++){
    if(rand()<0.55) continue;
    const zc=(j+0.5)*PITCH + (rand()-0.5)*blockSize*0.7;
    const side=rand()<0.5?-1:1;
    parked.push({x:i*PITCH+side*(ROAD_W/2-2.4),z:zc,ry:0,c:carColors[Math.floor(rand()*carColors.length)]});
  }
  const pb=new THREE.InstancedMesh(carBody,bodyMat,parked.length);
  const pc=new THREE.InstancedMesh(carCabin,cabinMat,parked.length);
  { const m=new THREE.Matrix4(), q=new THREE.Quaternion(), v=new THREE.Vector3(), col=new THREE.Color();
    parked.forEach((p,i)=>{
      q.setFromAxisAngle(new THREE.Vector3(0,1,0),p.ry);
      m.compose(v.set(p.x,0.72,p.z),q,new THREE.Vector3(1,1,1)); pb.setMatrixAt(i,m);
      m.compose(v.set(p.x,1.42,p.z-0.2),q,new THREE.Vector3(1,1,1)); pc.setMatrixAt(i,m);
      col.setHex(p.c); pb.setColorAt(i,col);
    }); pb.instanceColor.needsUpdate=true; }
  group.add(pb); group.add(pc);

  return {group, colliders, lampPos, kerbs};
}

/* ================= race routes ================= */
// gates are at road intersections: grid coords (i,j)
export const STAGES=[
  { id:1, name:'كورنيش النيل', desc:'طريق سريع — 6 بوابات', gates:[[0,0],[0,1],[0,2],[1,2],[2,2],[2,1],[2,0]] },
  { id:2, name:'وسط البلد', desc:'شوارع ضيقة وتكاتر — 9 بوابات', gates:[[0,0],[1,0],[2,0],[2,1],[2,2],[1,2],[1,1],[0,1],[-1,1]] },
  { id:3, name:'الدائري الكبير', desc:'لفة كاملة على المدينة — 12 بوابة', gates:[[0,0],[0,-1],[0,-2],[1,-2],[2,-2],[3,-2],[3,-1],[3,0],[3,1],[3,2],[2,2],[1,2]] },
];

export function gateWorldPos(g){ return new THREE.Vector3(g[0]*PITCH, 0, g[1]*PITCH); }

export function makeGate(){
  const g=new THREE.Group();
  const mat=new THREE.MeshStandardMaterial({color:0x0b1020,emissive:0x2f6fff,emissiveIntensity:1.6,roughness:.4,metalness:.3});
  const postGeo=new THREE.BoxGeometry(0.7,9,0.7);
  const l=new THREE.Mesh(postGeo,mat); l.position.set(-ROAD_W*0.42,4.5,0);
  const r=new THREE.Mesh(postGeo,mat); r.position.set(ROAD_W*0.42,4.5,0);
  const topGeo=new THREE.BoxGeometry(ROAD_W*0.86,0.7,0.7);
  const top=new THREE.Mesh(topGeo,mat); top.position.set(0,9,0);
  const beamMat=new THREE.MeshBasicMaterial({color:0x66aaff,transparent:true,opacity:0.16,side:THREE.DoubleSide,depthWrite:false});
  const beam=new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W*0.84,8.6),beamMat); beam.position.set(0,4.6,0);
  g.add(l,r,top,beam);
  g.userData.mat=mat; g.userData.beam=beamMat;
  return g;
}

/* ================= moving traffic ================= */
export function buildTraffic(scene, count=14, seed=99){
  const r=rng(seed);
  const body=new THREE.BoxGeometry(1.86,0.80,4.30);
  const cabin=new THREE.BoxGeometry(1.62,0.58,2.10);
  const mat=new THREE.MeshPhysicalMaterial({roughness:.3,metalness:.5,clearcoat:1,clearcoatRoughness:.15,envMapIntensity:1.05});
  const cabMat=new THREE.MeshPhysicalMaterial({color:0x0a0e16,roughness:.1,metalness:.9,clearcoat:1,envMapIntensity:1.3});
  const bI=new THREE.InstancedMesh(body,mat,count);
  const cI=new THREE.InstancedMesh(cabin,cabMat,count);
  bI.frustumCulled=false; cI.frustumCulled=false;
  scene.add(bI); scene.add(cI);
  const colors=[0x2b3550,0xd9dde6,0x101216,0x8b1a1a,0x2f6b45,0x9a9ea8,0x243a63,0xc9a227];
  const cars=[];
  const half=CITY_HALF;
  for(let i=0;i<count;i++){
    const alongZ = r()<0.5;
    const roadIdx = Math.round((r()*2-1)*GRID);
    const dir = r()<0.5?1:-1;
    const lane = (r()<0.5?-1:1)*ROAD_W*0.22;
    cars.push({
      alongZ, dir, lane,
      fixed: roadIdx*PITCH,
      t: (r()*2-1)*half,
      speed: 9+r()*9,
      cur: 9+r()*9,
      color: colors[Math.floor(r()*colors.length)]
    });
  }
  const m=new THREE.Matrix4(), q=new THREE.Quaternion(), v=new THREE.Vector3(), sc=new THREE.Vector3(1,1,1);
  const col=new THREE.Color();
  cars.forEach((c,i)=>{ col.setHex(c.color); bI.setColorAt(i,col); });
  bI.instanceColor.needsUpdate=true;

  function update(dt, player){
    for(let i=0;i<cars.length;i++){
      const c=cars[i];
      // slow down if the player is right ahead in the same lane
      let target=c.speed;
      if(player){
        const dx = c.alongZ ? (c.fixed+c.lane - player.x) : (c.t - player.x);
        const dz = c.alongZ ? (c.t - player.z) : (c.fixed+c.lane - player.z);
        const ahead = c.alongZ ? dz*c.dir : dx*c.dir;
        const lateral = c.alongZ ? Math.abs(dx) : Math.abs(dz);
        if(ahead>0 && ahead<14 && lateral<3.2) target=0;
      }
      c.cur += (target-c.cur)*Math.min(1,dt*3);
      c.t += c.dir*c.cur*dt;
      if(c.t> half) c.t=-half;
      if(c.t<-half) c.t= half;
      const x = c.alongZ ? c.fixed + c.lane : c.t;
      const z = c.alongZ ? c.t : c.fixed + c.lane;
      const ry = c.alongZ ? (c.dir>0?0:Math.PI) : (c.dir>0?Math.PI/2:-Math.PI/2);
      q.setFromAxisAngle(new THREE.Vector3(0,1,0), ry);
      m.compose(v.set(x,0.70,z),q,sc); bI.setMatrixAt(i,m);
      m.compose(v.set(x,1.38,z),q,sc); cI.setMatrixAt(i,m);
    }
    bI.instanceMatrix.needsUpdate=true;
    cI.instanceMatrix.needsUpdate=true;
  }
  return {update};
}
