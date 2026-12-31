import * as THREE from '../vendor/three.module.min.js';
import { shadowTexture } from './city.js';

/* ---------- geometry helpers ---------- */
function mergeVerts(geo, tol = 1e-4){
  const pos = geo.attributes.position, map = new Map(), verts = [], remap = new Int32Array(pos.count);
  const k = (x,y,z)=>Math.round(x/tol)+','+Math.round(y/tol)+','+Math.round(z/tol);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i), key=k(x,y,z);
    let id=map.get(key);
    if(id===undefined){ id=verts.length/3; verts.push(x,y,z); map.set(key,id); }
    remap[i]=id;
  }
  const idx=[];
  const src = geo.index ? geo.index.array : null;
  if(src){ for(let i=0;i<src.length;i++) idx.push(remap[src[i]]); }
  else { for(let i=0;i<pos.count;i++) idx.push(remap[i]); }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts,3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function roundedBox(w,h,d,r,seg=10){
  const g=new THREE.BoxGeometry(w,h,d,seg,seg,seg);
  const p=g.attributes.position;
  const hw=w/2-r, hh=h/2-r, hd=d/2-r;
  for(let i=0;i<p.count;i++){
    let x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const qx=Math.max(-hw,Math.min(hw,x)), qy=Math.max(-hh,Math.min(hh,y)), qz=Math.max(-hd,Math.min(hd,z));
    let nx=x-qx, ny=y-qy, nz=z-qz;
    const len=Math.hypot(nx,ny,nz);
    if(len>1e-6){ const s=r/len; x=qx+nx*s; y=qy+ny*s; z=qz+nz*s; }
    p.setXYZ(i,x,y,z);
  }
  const m=mergeVerts(g);
  g.dispose();
  return m;
}

const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
const WHEEL_R=0.39;

/* ---------- car model ---------- */
export function createCar(opts={}){
  const color = opts.color ?? 0xd81b2c;
  const root = new THREE.Group();
  const body = new THREE.Group();          // suspension / roll rig
  root.add(body);

  const paint = new THREE.MeshPhysicalMaterial({
    color, metalness:.55, roughness:.22, clearcoat:1, clearcoatRoughness:.05,
    envMapIntensity:1.35, sheen:.2
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color:0x080b12, metalness:1, roughness:.06, clearcoat:1, clearcoatRoughness:.03,
    envMapIntensity:1.7
  });
  const dark = new THREE.MeshStandardMaterial({color:0x0b0d11, metalness:.55, roughness:.45});
  const chrome = new THREE.MeshStandardMaterial({color:0xcfd6e2, metalness:1, roughness:.16, envMapIntensity:1.4});
  const rubber = new THREE.MeshStandardMaterial({color:0x0a0a0c, roughness:.9, metalness:.02});
  const rimMat = new THREE.MeshStandardMaterial({color:0x6f7784, metalness:1, roughness:.28, envMapIntensity:1.5});
  const rimDark = new THREE.MeshStandardMaterial({color:0x14171d, metalness:.6, roughness:.5});
  const lampW = new THREE.MeshStandardMaterial({color:0xffffff, emissive:0xfff3d6, emissiveIntensity:2.6, roughness:.2});
  const lampR = new THREE.MeshStandardMaterial({color:0x3a0000, emissive:0xff1a10, emissiveIntensity:1.1, roughness:.3});

  const paintFlat = paint;

  /* --- body: lofted cross-sections (smooth, closed-body supercar) --- */
  const clamp01=v=>v<0?0:(v>1?1:v);
  const cat=(p0,p1,p2,p3,t)=>{ const t2=t*t,t3=t2*t;
    return 0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3); };

  // z: + front.  w: half width.  yb/yt: lower/upper surface.  e: cross-section roundness
  const KEYS=[
    {z:-2.24,w:0.90,yb:0.34,yt:0.74,e:3.6},
    {z:-2.08,w:0.99,yb:0.28,yt:0.83,e:3.8},
    {z:-1.88,w:1.04,yb:0.27,yt:0.875,e:3.9},
    {z:-1.66,w:1.04,yb:0.24,yt:0.885,e:3.6},
    {z:-1.47,w:1.06,yb:0.22,yt:0.885,e:3.8},
    {z:-1.28,w:1.05,yb:0.22,yt:0.875,e:3.8},
    {z:-1.04,w:1.03,yb:0.21,yt:0.85,e:3.8},
    {z:-0.60,w:1.01,yb:0.20,yt:0.83,e:3.8},
    {z:-0.10,w:0.99,yb:0.20,yt:0.80,e:3.6},
    {z: 0.42,w:0.98,yb:0.20,yt:0.79,e:3.6},
    {z: 0.92,w:0.985,yb:0.20,yt:0.79,e:3.6},
    {z: 1.16,w:1.00,yb:0.23,yt:0.80,e:3.6},
    {z: 1.32,w:1.03,yb:0.23,yt:0.815,e:3.8},
    {z: 1.50,w:1.05,yb:0.22,yt:0.825,e:3.8},
    {z: 1.68,w:1.02,yb:0.24,yt:0.805,e:3.6},
    {z: 1.92,w:0.96,yb:0.26,yt:0.75,e:3.2},
    {z: 2.12,w:0.86,yb:0.25,yt:0.65,e:2.9},
    {z: 2.26,w:0.72,yb:0.31,yt:0.53,e:2.5},
  ];
  const WHEEL_Y=0.39;
  const ARCHES=[{z:1.50,r:0.435},{z:-1.47,r:0.435}];
  function sampleKeys(keys,z){
    let i=0; while(i<keys.length-2 && z>keys[i+1].z) i++;
    const k0=keys[Math.max(0,i-1)],k1=keys[i],k2=keys[i+1],k3=keys[Math.min(keys.length-1,i+2)];
    const t=clamp01((z-k1.z)/(k2.z-k1.z));
    const f=(a,b,c,d)=>cat(a,b,c,d,t);
    let yb=f(k0.yb,k1.yb,k2.yb,k3.yb), yt=f(k0.yt,k1.yt,k2.yt,k3.yt);
    for(const a of ARCHES){
      const dz=Math.abs(z-a.z);
      if(dz<a.r) yb=Math.max(yb, WHEEL_Y + Math.sqrt(a.r*a.r-dz*dz));
    }
    yb=Math.min(yb, yt-0.045);
    return {w:f(k0.w,k1.w,k2.w,k3.w), yb, yt, e:f(k0.e,k1.e,k2.e,k3.e)};
  }
  function ringPts(s,n){
    const cy=(s.yb+s.yt)/2, hh=Math.max(0.02,(s.yt-s.yb)/2), pts=[];
    for(let i=0;i<n;i++){
      const a=(i/n)*Math.PI*2 - Math.PI/2;
      const ca=Math.cos(a), sa=Math.sin(a);
      const x=s.w*Math.sign(ca)*Math.pow(Math.abs(ca), 2/s.e);
      const y=cy + hh*Math.sign(sa)*Math.pow(Math.abs(sa), 2/s.e);
      pts.push([x,y]);
    }
    return pts;
  }
  function loftGeo(keys,z0,z1,step,n){
    const rings=[];
    for(let z=z0; z<=z1+1e-6; z+=step) rings.push({z:Math.min(z,z1), s:sampleKeys(keys,Math.min(z,z1))});
    const pos=[], idx=[];
    for(const r of rings){ for(const p of ringPts(r.s,n)) pos.push(p[0],p[1],r.z); }
    for(let i=0;i<rings.length-1;i++) for(let j=0;j<n;j++){
      const j2=(j+1)%n;
      const a=i*n+j, b=i*n+j2, c=(i+1)*n+j, d=(i+1)*n+j2;
      idx.push(a,c,b, b,c,d);
    }
    const capAt=(ri,front)=>{
      const r=rings[ri], ci=pos.length/3;
      pos.push(0,(r.s.yb+r.s.yt)/2, r.z);
      for(let j=0;j<n;j++){ const j2=(j+1)%n;
        if(front) idx.push(ci, ri*n+j2, ri*n+j);
        else      idx.push(ci, ri*n+j, ri*n+j2);
      }
    };
    capAt(rings.length-1,true); capAt(0,false);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  const shellGeo = loftGeo(KEYS,-2.24,2.26,0.055,22);
  const shellMesh = new THREE.Mesh(shellGeo, paint);
  body.add(shellMesh);

  /* --- greenhouse: painted roof + glass, one smooth surface --- */
  const CAB=[
    {z:-1.54,w:0.60,yb:0.82,yt:0.87,e:2.6},
    {z:-1.30,w:0.72,yb:0.81,yt:1.00,e:2.8},
    {z:-1.02,w:0.80,yb:0.80,yt:1.10,e:3.0},
    {z:-0.60,w:0.835,yb:0.80,yt:1.155,e:3.2},
    {z:-0.10,w:0.84,yb:0.80,yt:1.175,e:3.2},
    {z: 0.30,w:0.83,yb:0.80,yt:1.16,e:3.2},
    {z: 0.62,w:0.79,yb:0.79,yt:1.10,e:3.0},
    {z: 0.88,w:0.70,yb:0.78,yt:0.96,e:2.8},
    {z: 1.06,w:0.60,yb:0.77,yt:0.815,e:2.6},
  ];
  {
    const g = loftGeo(CAB,-1.54,1.06,0.05,20);
    const p=g.attributes.position, ix=g.index.array;
    const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),N=new THREE.Vector3();
    const roofI=[], glassI=[];
    for(let i=0;i<ix.length;i+=3){
      A.fromBufferAttribute(p,ix[i]); B.fromBufferAttribute(p,ix[i+1]); C.fromBufferAttribute(p,ix[i+2]);
      N.subVectors(B,A).cross(C.clone().sub(A)).normalize();
      (N.y>0.60?roofI:glassI).push(ix[i],ix[i+1],ix[i+2]);
    }
    const mk=(list,mat)=>{ const gg=new THREE.BufferGeometry();
      gg.setAttribute('position',p); gg.setIndex(list); gg.computeVertexNormals();
      const m=new THREE.Mesh(gg,mat); body.add(m); return m; };
    mk(roofI, paintFlat);
    mk(glassI, glass);
  }

  /* --- engine deck, vents, intakes --- */
  const deck=new THREE.Mesh(roundedBox(1.42,0.10,0.72,0.05,6), paintFlat);
  deck.position.set(0,0.875,-1.86); deck.rotation.x=-0.04; body.add(deck);
  for(let i=0;i<4;i++){
    const slat=new THREE.Mesh(new THREE.BoxGeometry(1.18,0.035,0.055), dark);
    slat.position.set(0,0.925,-1.72-i*0.10); body.add(slat);
  }
  for(const s2 of [-1,1]){
    for(let k=0;k<3;k++){
      const gill=new THREE.Mesh(new THREE.BoxGeometry(0.035,0.035,0.46), dark);
      gill.position.set(s2*0.985,0.545+k*0.075,-0.92); gill.rotation.z=s2*0.06; body.add(gill);
    }
    const vent=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.022,0.34), dark);
    vent.position.set(s2*0.44,0.808,1.30); vent.rotation.x=-0.06; body.add(vent);
  }

  /* --- rear wing, properly attached --- */
  {
    const wing=new THREE.Mesh(roundedBox(1.76,0.075,0.46,0.03,6), dark);
    wing.position.set(0,1.245,-1.90); wing.rotation.x=0.15; body.add(wing);
    for(const s2 of [-1,1]){
      const fin=new THREE.Mesh(roundedBox(0.10,0.42,0.30,0.04,4), dark);
      fin.position.set(s2*0.58,1.045,-1.90); fin.rotation.x=-0.10; body.add(fin);
      const base=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.06,0.40), dark);
      base.position.set(s2*0.58,0.885,-1.88); body.add(base);
      const plate=new THREE.Mesh(roundedBox(0.04,0.20,0.46,0.02,4), dark);
      plate.position.set(s2*0.885,1.245,-1.90); body.add(plate);
    }
  }

  /* --- bumpers, skirts, splitter, diffuser --- */
  const grille=new THREE.Mesh(roundedBox(0.86,0.13,0.08,0.03,4), dark);
  grille.position.set(0,0.40,2.245); body.add(grille);
  const splitter=new THREE.Mesh(roundedBox(1.72,0.06,0.50,0.03,4), dark);
  splitter.position.set(0,0.185,2.14); body.add(splitter);
  const diffuser=new THREE.Mesh(roundedBox(1.46,0.16,0.34,0.04,4), dark);
  diffuser.position.set(0,0.235,-2.16); body.add(diffuser);
  for(const s of [-1,1]){
    const skirt=new THREE.Mesh(roundedBox(0.09,0.14,1.9,0.04,4), dark);
    skirt.position.set(s*0.985,0.215,-0.10); body.add(skirt);
  }

  /* --- mirrors --- */
  for(const s of [-1,1]){
    const arm=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.045,0.045), dark);
    arm.position.set(s*0.90,1.02,0.80); body.add(arm);
    const mir=new THREE.Mesh(roundedBox(0.19,0.085,0.11,0.03,4), paintFlat);
    mir.position.set(s*1.01,1.00,0.78); body.add(mir);
  }

  /* --- lights --- */
  const hlGeo=roundedBox(0.34,0.055,0.11,0.025,4);
  for(const s of [-1,1]){
    const hl=new THREE.Mesh(hlGeo, lampW); hl.position.set(s*0.56,0.585,2.16); hl.rotation.x=-0.16; hl.rotation.z=s*0.12; body.add(hl);
    const tl=new THREE.Mesh(new THREE.BoxGeometry(0.34,0.055,0.04), lampR);
    tl.position.set(s*0.50,0.735,-2.225); body.add(tl);
    const ex=new THREE.Mesh(new THREE.CylinderGeometry(0.075,0.075,0.15,10), chrome);
    ex.rotation.x=Math.PI/2; ex.position.set(s*0.34,0.335,-2.20); body.add(ex);
  }
  const bar=new THREE.Mesh(new THREE.BoxGeometry(0.56,0.030,0.04), lampR);
  bar.position.set(0,0.735,-2.228); body.add(bar);

  const glowMat=new THREE.SpriteMaterial({map:shadowTexture(),color:0xfff0cf,transparent:true,opacity:.32,blending:THREE.AdditiveBlending,depthWrite:false});
  for(const s of [-1,1]){
    const sp=new THREE.Sprite(glowMat.clone()); sp.scale.set(1.3,1.3,1);
    sp.position.set(s*0.52,0.60,2.19); body.add(sp);
  }

  /* --- wheels --- */
  const tyreGeo = new THREE.CylinderGeometry(WHEEL_R,WHEEL_R,0.30,22,1);
  const hubGeo  = new THREE.CylinderGeometry(0.095,0.095,0.28,10,1);
  const discGeo = new THREE.CylinderGeometry(0.225,0.225,0.24,14,1);
  const spokeGeo= new THREE.BoxGeometry(0.05,0.19,0.042);
  const wheels=[];
  for(let i=0;i<4;i++){
    const front = i<2;
    const sx = (i%2===0? -1: 1);
    const wz = front ? 1.50 : -1.47;
    const pivot = new THREE.Group();
    pivot.position.set(sx*0.815, WHEEL_Y, wz);
    const spin = new THREE.Group();
    const tyre = new THREE.Mesh(tyreGeo, rubber); tyre.rotation.z=Math.PI/2;
    const disc = new THREE.Mesh(discGeo, rimDark); disc.rotation.z=Math.PI/2;
    const hub  = new THREE.Mesh(hubGeo, rimMat);  hub.rotation.z=Math.PI/2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.255,0.026,6,20), rimMat);
    ring.rotation.y=Math.PI/2; ring.position.x = sx*0.125;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.205,0.019,6,18), rimMat);
    ring2.rotation.y=Math.PI/2; ring2.position.x = sx*0.125;
    spin.add(tyre, disc, hub, ring, ring2);
    for(let k=0;k<6;k++){
      const a=(k/6)*Math.PI*2;
      const sp=new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(sx*0.125, Math.cos(a)*0.145, Math.sin(a)*0.145);
      sp.rotation.x = -a;
      spin.add(sp);
    }
    // brake caliper
    const cal=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.13,0.10), new THREE.MeshStandardMaterial({color:0xb0121c,metalness:.4,roughness:.4}));
    cal.position.set(sx*0.02, 0.10, -0.12); spin.add(cal);
    // dark inner wheel well so the arch never shows through the car
    const well=new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R+0.055,WHEEL_R+0.055,0.40,16,1,true), new THREE.MeshStandardMaterial({color:0x0a0b0e,roughness:.95,metalness:.05,side:THREE.DoubleSide}));
    well.rotation.z=Math.PI/2; well.position.set(sx*0.02,0,0); spin.add(well);
    pivot.add(spin); root.add(pivot);
    wheels.push({pivot, spin, front});
  }

  /* --- soft shadow --- */
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.5,4.9),
    new THREE.MeshBasicMaterial({map:shadowTexture(), transparent:true, depthWrite:false, opacity:.32}));
  sh.rotation.x=-Math.PI/2; sh.position.y=0.03; root.add(sh);

  root.traverse(o=>{ if(o.isMesh){ o.castShadow=false; o.receiveShadow=false; } });
  return {root, body, wheels, shellMesh};
}

/* ---------- arcade physics ---------- */
export class Vehicle{
  constructor(){
    this.pos = new THREE.Vector3(0,0,0);
    this.yaw = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.steer = 0;
    this.steerTarget = 0;
    this.roll = 0; this.pitch = 0;
    this.wheelSpin = 0;
    this.maxSpeed = 62;
    this.accel = 9.2;
    this.brakePower = 20;
    this.grip = 7.6;
    this.wheelbase = 2.86;
    this.latAccel = 0; this.longAccel = 0;
    this.collided = false;
    this.offroad = false;
  }
  reset(x,z,yaw){
    this.pos.set(x,0,z); this.yaw=yaw; this.vLong=0; this.vLat=0; this.steer=0; this.roll=0; this.pitch=0;
  }
  get speedKmh(){ return Math.abs(this.vLong)*3.6; }
  update(dt, input, colliders, worldHalf){
    const prevLong = this.vLong;
    // ---- steering ----
    const speedFactor = 1 - 0.62*clamp(Math.abs(this.vLong)/45,0,1);
    this.steerTarget = input.steer * 0.62 * speedFactor;
    const steerRate = 6.5*dt;
    this.steer += clamp(this.steerTarget - this.steer, -steerRate, steerRate);

    // ---- longitudinal ----
    const thr = input.throttle, brk = input.brake, hb = input.handbrake;
    if(thr>0){
      const falloff = 1 - clamp(Math.abs(this.vLong)/this.maxSpeed,0,1);
      this.vLong += thr*this.accel*(0.35+0.65*falloff)*dt;
    }
    if(brk>0){
      if(this.vLong > 0.6) this.vLong -= brk*this.brakePower*dt;
      else this.vLong -= brk*5.5*dt;            // reverse
      this.vLong = Math.max(this.vLong, -12);
    }
    if(hb) this.vLong -= Math.sign(this.vLong)*4.2*dt;
    // drag + rolling resistance
    this.vLong -= (0.00095*this.vLong*Math.abs(this.vLong) + 0.42*Math.sign(this.vLong))*dt;
    if(Math.abs(this.vLong)<0.12 && thr===0 && brk===0) this.vLong=0;
    this.vLong = clamp(this.vLong, -14, this.maxSpeed);

    // ---- yaw (bicycle model with lateral-accel cap) ----
    let yawRate = (this.vLong/this.wheelbase)*Math.tan(this.steer);
    const maxLat = hb ? 26 : 15.5;
    const cap = Math.abs(this.vLong)>0.6 ? maxLat/Math.abs(this.vLong) : 4;
    yawRate = clamp(yawRate, -cap, cap);
    if(hb) yawRate *= 1.35;
    this.yaw += yawRate*dt;

    // ---- lateral slip ----
    this.vLat += -yawRate*this.vLong*dt;                 // inertia pushes sideways
    const grip = hb ? 1.15 : this.grip;
    this.vLat *= Math.exp(-grip*dt);
    this.vLat = clamp(this.vLat, -22, 22);

    // ---- integrate ----
    const f = new THREE.Vector3(Math.sin(this.yaw),0,Math.cos(this.yaw));
    const r = new THREE.Vector3(Math.cos(this.yaw),0,-Math.sin(this.yaw));
    const vel = f.clone().multiplyScalar(this.vLong).add(r.clone().multiplyScalar(this.vLat));
    this.pos.addScaledVector(vel, dt);

    // ---- collisions with buildings ----
    this.collided=false;
    const rad = 1.55;
    for(const c of colliders){
      if(this.pos.x < c.x0-rad || this.pos.x > c.x1+rad || this.pos.z < c.z0-rad || this.pos.z > c.z1+rad) continue;
      const cx = clamp(this.pos.x, c.x0, c.x1), cz = clamp(this.pos.z, c.z0, c.z1);
      let nx = this.pos.x-cx, nz = this.pos.z-cz;
      let d = Math.hypot(nx,nz);
      if(d < 1e-4){ nx = this.pos.x < (c.x0+c.x1)/2 ? -1:1; nz=0; d=1; }
      const pen = rad-d;
      if(pen>0){
        nx/=d; nz/=d;
        this.pos.x += nx*pen; this.pos.z += nz*pen;
        const into = vel.x*nx + vel.z*nz;
        if(into<0){
          const fwd = new THREE.Vector3(Math.sin(this.yaw),0,Math.cos(this.yaw));
          this.vLong = (vel.x - nx*into*1.25)*fwd.x + (vel.z - nz*into*1.25)*fwd.z;
          this.vLong *= 0.55;
          this.vLat *= 0.4;
          this.collided = true;
        }
      }
    }
    // world bounds
    if(worldHalf){
      this.pos.x = clamp(this.pos.x, -worldHalf, worldHalf);
      this.pos.z = clamp(this.pos.z, -worldHalf, worldHalf);
    }

    // ---- body attitude (suspension rig) ----
    this.latAccel = yawRate*this.vLong + this.vLat*2.0;
    this.longAccel = (this.vLong - prevLong)/Math.max(dt,1e-4);
    const targetRoll = clamp(-this.latAccel*0.0085, -0.10, 0.10);
    const targetPitch = clamp(this.longAccel*0.006, -0.055, 0.055);
    this.roll += (targetRoll-this.roll)*Math.min(1,dt*7);
    this.pitch += (targetPitch-this.pitch)*Math.min(1,dt*6);

    this.wheelSpin += (this.vLong/WHEEL_R)*dt;
    return this;
  }
}

export function applyVehicleToModel(v, model, dt){
  model.root.position.set(v.pos.x, 0, v.pos.z);
  model.root.rotation.y = v.yaw;
  model.body.rotation.z = v.roll;
  model.body.rotation.x = v.pitch;
  model.body.position.y = Math.sin(performance.now()*0.012)*0.006 + Math.abs(v.roll)*0.05;
  for(const w of model.wheels){
    if(w.front) w.pivot.rotation.y = v.steer*0.9;
    w.spin.rotation.x = -v.wheelSpin;
  }
}
