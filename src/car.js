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
const WHEEL_R=0.345;
const WHEEL_Y=0.345;
const AXLE_F=1.42, AXLE_R=-1.30;

export const CAR_KEYS={ WHEEL_R, WHEEL_Y, AXLE_F, AXLE_R };

/* ---- side profile: one source of truth for the 2D sheet and the 3D loft ---- */
// [z, y] with z + toward the front
export const SIDE_TOP=[
  [-2.33,0.790],[-2.28,0.855],[-2.15,0.890],[-1.95,0.905],[-1.55,0.925],
  [-1.15,0.945],[-0.88,0.985],[-0.58,1.048],[-0.30,1.115],[-0.05,1.150],
  [ 0.18,1.120],[ 0.34,1.045],[ 0.52,0.930],[ 0.75,0.820],[ 0.95,0.802],
  [ 1.20,0.800],[ 1.60,0.795],[ 1.85,0.775],[ 2.05,0.722],[ 2.20,0.648],
  [ 2.33,0.578]
];
export const SIDE_BOT=[
  [-2.33,0.540],[-2.24,0.280],[-2.05,0.160],[-1.60,0.115],[-0.60,0.105],
  [ 0.20,0.100],[ 1.20,0.105],[ 1.90,0.115],[ 2.26,0.150],[ 2.33,0.330]
];
export const WIDTH=[
  [-2.33,0.800],[-2.20,0.940],[-1.95,1.000],[-1.30,1.030],[-0.90,1.000],
  [-0.30,0.970],[ 0.30,0.980],[ 0.90,1.000],[ 1.20,1.020],[ 1.42,1.030],
  [ 1.75,1.010],[ 2.05,0.960],[ 2.22,0.880],[ 2.32,0.740]
];
export const GLASS_Z=[-0.62,0.78];
export function glassYAt(z){ return Math.max(0.865, topAt(z)-0.275); }
export const ARCHES=[{z:AXLE_F,r:WHEEL_R+0.050},{z:AXLE_R,r:WHEEL_R+0.050}];

function interp(keys,z){
  if(z<=keys[0][0]) return keys[0][1];
  const n=keys.length;
  if(z>=keys[n-1][0]) return keys[n-1][1];
  let i=0; while(i<n-2 && z>keys[i+1][0]) i++;
  const t=(z-keys[i][0])/(keys[i+1][0]-keys[i][0]);
  const t2=t*t*(3-2*t);                       // smoothstep keeps the outline fair
  return keys[i][1]*(1-t2)+keys[i+1][1]*t2;
}
export function topAt(z){ return interp(SIDE_TOP,z); }
export function botAt(z){ return Math.min(interp(SIDE_BOT,z), topAt(z)-0.05); }
export function archTopAt(z){
  let y=0;
  for(const a of ARCHES){ const dz=Math.abs(z-a.z); if(dz<a.r) y=Math.max(y, WHEEL_Y+Math.sqrt(a.r*a.r-dz*dz)); }
  return y;
}
export function widthAt(z){ return interp(WIDTH,z); }
export function shoulderAt(z){ const t=topAt(z), b=botAt(z); return b+(t-b)*0.58; }

/* ---------- car model ---------- */
export function createCar(opts={}){
  const color = opts.color ?? 0xd81b2c;
  const root = new THREE.Group();
  const body = new THREE.Group();          // suspension / roll rig
  root.add(body);

  const paint = new THREE.MeshPhysicalMaterial({
    color, metalness:.55, roughness:.20, clearcoat:1, clearcoatRoughness:.045,
    envMapIntensity:1.4, sheen:.2
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color:0x080b12, metalness:1, roughness:.05, clearcoat:1, clearcoatRoughness:.02,
    envMapIntensity:1.8
  });
  const dark = new THREE.MeshStandardMaterial({color:0x0b0d11, metalness:.55, roughness:.45});
  const chrome = new THREE.MeshStandardMaterial({color:0xcfd6e2, metalness:1, roughness:.16, envMapIntensity:1.4});
  const rubber = new THREE.MeshStandardMaterial({color:0x0a0a0c, roughness:.9, metalness:.02});
  const rimMat = new THREE.MeshStandardMaterial({color:0x6f7784, metalness:1, roughness:.28, envMapIntensity:1.5});
  const rimDark = new THREE.MeshStandardMaterial({color:0x14171d, metalness:.6, roughness:.5});
  const lampW = new THREE.MeshStandardMaterial({color:0xffffff, emissive:0xfff3d6, emissiveIntensity:2.6, roughness:.2});
  const lampR = new THREE.MeshStandardMaterial({color:0x3a0000, emissive:0xff1a10, emissiveIntensity:1.1, roughness:.3});
  const wellMat = new THREE.MeshStandardMaterial({color:0x07080b, roughness:.95, metalness:.05, side:THREE.DoubleSide});

  /* --- one lofted shell: lower body + greenhouse in a single surface --- */
  const N=24;
  function ringPts(z){
    const top=topAt(z), bot=botAt(z), w=widthAt(z), sh=shoulderAt(z);
    const cy=(top+bot)/2, hh=Math.max(0.03,(top-bot)/2);
    const pts=[];
    for(let i=0;i<N;i++){
      const a=(i/N)*Math.PI*2 - Math.PI/2;
      const ca=Math.cos(a), sa=Math.sin(a);
      const eUp=2.7, eLo=4.6;
      const p = sa>=0 ? eUp : eLo;
      let x = w*Math.sign(ca)*Math.pow(Math.abs(ca), 2/p);
      let y = cy + hh*Math.sign(sa)*Math.pow(Math.abs(sa), 2/p);
      if(y>sh){                                   // tumblehome: roof narrower than the shoulders
        const u=Math.min(1,(y-sh)/(top-sh));
        x *= 1 - 0.34*Math.pow(u,1.35);
      }
      const ay=archTopAt(z);                      // wheel arch: only the outer part of the floor lifts
      if(ay>0 && y<ay){
        const wIn=0.62, k=Math.min(1,Math.max(0,(Math.abs(x)-wIn*0.85)/Math.max(0.05,w-wIn*0.85)));
        y = y*(1-k) + ay*k;
      }
      pts.push([x,y]);
    }
    return pts;
  }
  function loft(z0,z1,step){
    const rings=[];
    for(let z=z0; z<=z1+1e-6; z+=step) rings.push({z:Math.min(z,z1), pts:ringPts(Math.min(z,z1))});
    const pos=[], idx=[];
    for(const r of rings) for(const p of r.pts) pos.push(p[0],p[1],r.z);
    for(let i=0;i<rings.length-1;i++) for(let j=0;j<N;j++){
      const j2=(j+1)%N;
      const a=i*N+j, b=i*N+j2, c=(i+1)*N+j, d=(i+1)*N+j2;
      idx.push(a,c,b, b,c,d);
    }
    const capAt=(ri,front)=>{
      const r=rings[ri], ci=pos.length/3;
      pos.push(0,(topAt(r.z)+botAt(r.z))/2, r.z);
      for(let j=0;j<N;j++){ const j2=(j+1)%N;
        if(front) idx.push(ci, ri*N+j2, ri*N+j);
        else      idx.push(ci, ri*N+j, ri*N+j2);
      }
    };
    capAt(rings.length-1,true); capAt(0,false);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  const shellGeo = loft(-2.31,2.30,0.05);
  {
    const p=shellGeo.attributes.position, ix=shellGeo.index.array;
    const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),Nv=new THREE.Vector3();
    const roofI=[], glassI=[];
    for(let i=0;i<ix.length;i+=3){
      A.fromBufferAttribute(p,ix[i]); B.fromBufferAttribute(p,ix[i+1]); C.fromBufferAttribute(p,ix[i+2]);
      Nv.subVectors(B,A).cross(C.clone().sub(A)).normalize();
      const zc=(A.z+B.z+C.z)/3, yc=(A.y+B.y+C.y)/3;
      const inCab = zc>GLASS_Z[0] && zc<GLASS_Z[1] && yc>glassYAt(zc);
      const isRoof = Nv.y>0.58 && zc<0.26;
      (inCab && !isRoof ? glassI : roofI).push(ix[i],ix[i+1],ix[i+2]);
    }
    const mk=(list,mat)=>{ const gg=new THREE.BufferGeometry();
      gg.setAttribute('position',p); gg.setIndex(list); gg.computeVertexNormals();
      const m=new THREE.Mesh(gg,mat); body.add(m); return m; };
    mk(roofI, paint);
    mk(glassI, glass);
  }

  /* --- rear deck slats + side gills --- */
  for(let i=0;i<4;i++){
    const slat=new THREE.Mesh(new THREE.BoxGeometry(1.10,0.03,0.05), dark);
    slat.position.set(0,topAt(-1.86-i*0.10)+0.002,-1.86-i*0.10); body.add(slat);
  }
  for(const s2 of [-1,1]){
    for(let k=0;k<3;k++){
      const gill=new THREE.Mesh(new THREE.BoxGeometry(0.03,0.032,0.42), dark);
      gill.position.set(s2*(widthAt(-0.95)-0.02),0.50+k*0.07,-0.95); gill.rotation.z=s2*0.05; body.add(gill);
    }
    const vent=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.02,0.30), dark);
    vent.position.set(s2*0.42,topAt(1.28)-0.012,1.28); body.add(vent);
  }

  /* --- rear wing: compact, sitting on the deck --- */
  {
    const wz=-2.06, wy=1.075;
    const wing=new THREE.Mesh(roundedBox(1.50,0.055,0.34,0.025,5), dark);
    wing.position.set(0,wy,wz); wing.rotation.x=0.13; body.add(wing);
    for(const s2 of [-1,1]){
      const plate=new THREE.Mesh(roundedBox(0.03,0.14,0.32,0.015,4), dark);
      plate.position.set(s2*0.75,wy+0.02,wz); body.add(plate);
      const fin=new THREE.Mesh(roundedBox(0.06,0.24,0.20,0.02,4), dark);
      fin.position.set(s2*0.46,wy-0.13,wz+0.02); fin.rotation.x=-0.16; body.add(fin);
    }
  }

  /* --- bumpers, skirts, splitter, diffuser --- */
  const grille=new THREE.Mesh(roundedBox(0.80,0.11,0.07,0.03,4), dark);
  grille.position.set(0,0.42,2.300); body.add(grille);
  const splitter=new THREE.Mesh(roundedBox(1.76,0.05,0.34,0.025,4), dark);
  splitter.position.set(0,0.135,2.26); body.add(splitter);
  const diffuser=new THREE.Mesh(roundedBox(1.50,0.14,0.30,0.04,4), dark);
  diffuser.position.set(0,0.225,-2.20); body.add(diffuser);
  for(const s of [-1,1]){
    const skirt=new THREE.Mesh(roundedBox(0.08,0.11,1.7,0.03,4), dark);
    skirt.position.set(s*(widthAt(-0.15)-0.03),0.185,-0.15); body.add(skirt);
  }

  /* --- mirrors --- */
  for(const s of [-1,1]){
    const arm=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.04,0.04), dark);
    arm.position.set(s*0.94,0.905,0.60); body.add(arm);
    const mir=new THREE.Mesh(roundedBox(0.17,0.075,0.10,0.03,4), paint);
    mir.position.set(s*1.02,0.885,0.58); body.add(mir);
  }

  /* --- lights --- */
  const hlGeo=roundedBox(0.32,0.05,0.10,0.02,4);
  for(const s of [-1,1]){
    const hl=new THREE.Mesh(hlGeo, lampW); hl.position.set(s*0.58,0.640,2.245); hl.rotation.x=-0.20; hl.rotation.z=s*0.10; body.add(hl);
    const tl=new THREE.Mesh(new THREE.BoxGeometry(0.32,0.05,0.035), lampR);
    tl.position.set(s*0.52,0.800,-2.320); body.add(tl);
    const ex=new THREE.Mesh(new THREE.CylinderGeometry(0.070,0.070,0.13,10), chrome);
    ex.rotation.x=Math.PI/2; ex.position.set(s*0.30,0.38,-2.315); body.add(ex);
  }
  const bar=new THREE.Mesh(new THREE.BoxGeometry(0.52,0.028,0.035), lampR);
  bar.position.set(0,0.800,-2.323); body.add(bar);

  const glowMat=new THREE.SpriteMaterial({map:shadowTexture(),color:0xfff0cf,transparent:true,opacity:.30,blending:THREE.AdditiveBlending,depthWrite:false});
  for(const s of [-1,1]){
    const sp=new THREE.Sprite(glowMat.clone()); sp.scale.set(1.2,1.2,1);
    sp.position.set(s*0.56,0.645,2.30); body.add(sp);
  }

  /* --- wheels --- */
  const WX=0.775, WW=0.285;
  const tyreGeo = new THREE.CylinderGeometry(WHEEL_R,WHEEL_R,WW,22,1);
  const hubGeo  = new THREE.CylinderGeometry(0.090,0.090,WW-0.01,10,1);
  const discGeo = new THREE.CylinderGeometry(0.215,0.215,WW-0.03,14,1);
  const spokeGeo= new THREE.BoxGeometry(0.045,0.175,0.038);
  const wellGeo = new THREE.CylinderGeometry(WHEEL_R+0.012,WHEEL_R+0.012,0.52,18,1,true);
  const wheels=[];
  for(let i=0;i<4;i++){
    const front = i<2;
    const sx = (i%2===0? -1: 1);
    const wz = front ? AXLE_F : AXLE_R;
    const pivot = new THREE.Group();
    pivot.position.set(sx*WX, WHEEL_Y, wz);
    const spin = new THREE.Group();
    const tyre = new THREE.Mesh(tyreGeo, rubber); tyre.rotation.z=Math.PI/2;
    const disc = new THREE.Mesh(discGeo, rimDark); disc.rotation.z=Math.PI/2;
    const hub  = new THREE.Mesh(hubGeo, rimMat);  hub.rotation.z=Math.PI/2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.242,0.024,6,20), rimMat);
    ring.rotation.y=Math.PI/2; ring.position.x = sx*(WW/2-0.02);
    spin.add(tyre, disc, hub, ring);
    for(let k=0;k<6;k++){
      const a=(k/6)*Math.PI*2;
      const sp=new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(sx*(WW/2-0.02), Math.cos(a)*0.135, Math.sin(a)*0.135);
      sp.rotation.x = -a;
      spin.add(sp);
    }
    const cal=new THREE.Mesh(new THREE.BoxGeometry(0.06,0.12,0.09), new THREE.MeshStandardMaterial({color:0xb0121c,metalness:.4,roughness:.4}));
    cal.position.set(sx*0.0, 0.09, -0.11); spin.add(cal);
    const well=new THREE.Mesh(wellGeo, wellMat);
    well.rotation.z=Math.PI/2; well.position.set(sx*0.05,0,0); spin.add(well);
    pivot.add(spin); root.add(pivot);
    wheels.push({pivot, spin, front});
  }

  /* --- soft shadow --- */
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.5,4.9),
    new THREE.MeshBasicMaterial({map:shadowTexture(), transparent:true, depthWrite:false, opacity:.32}));
  sh.rotation.x=-Math.PI/2; sh.position.y=0.03; root.add(sh);

  root.traverse(o=>{ if(o.isMesh){ o.castShadow=false; o.receiveShadow=false; } });
  return {root, body, wheels, shellMesh: body.children[0]};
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
      // circle vs rotated box (OBB) — an axis-aligned box around a turned
      // building used to reach across the road and stop the car in mid-air
      const dx0=this.pos.x-c.x, dz0=this.pos.z-c.z;
      if(Math.abs(dx0) > c.hx+c.hz+rad+2 || Math.abs(dz0) > c.hx+c.hz+rad+2) continue;
      const ca=Math.cos(c.ry), sa=Math.sin(c.ry);
      const lx=dx0*ca - dz0*sa, lz=dx0*sa + dz0*ca;
      const cx=clamp(lx,-c.hx,c.hx), cz=clamp(lz,-c.hz,c.hz);
      let nx0=lx-cx, nz0=lz-cz;
      let d=Math.hypot(nx0,nz0);
      if(d<1e-4){ nx0 = c.hx-Math.abs(lx) < c.hz-Math.abs(lz) ? (Math.sign(lx)||1) : 0;
                  nz0 = nx0===0 ? (Math.sign(lz)||1) : 0; d=1; }
      const nx=(nx0*ca + nz0*sa)/d, nz=(-nx0*sa + nz0*ca)/d;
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
    const targetRoll = clamp(-this.latAccel*0.0125, -0.145, 0.145);
    const targetPitch = clamp(this.longAccel*0.0092, -0.078, 0.078);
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
