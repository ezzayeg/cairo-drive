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

  /* --- main shell --- */
  const L=4.52, W=1.98, H=0.74, R=0.155;
  const shell = roundedBox(W,H,L,R,14);
  {
    const p = shell.attributes.position;
    for(let i=0;i<p.count;i++){
      let x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      const t = z/(L/2);                                  // -1 rear .. +1 nose
      const at = Math.abs(t);
      // plan-view taper: gentle to the nose, wider haunches over the rear wheels
      let wS = 1 - 0.13*Math.pow(clamp((at-0.30)/0.70,0,1),1.9);
      wS += 0.045*Math.exp(-Math.pow((at-0.62)/0.16,2));
      if(t<-0.62) wS *= 1 - 0.13*clamp((-t-0.62)/0.38,0,1);
      x *= wS;
      // wedge: nose sits lower than the tail
      y -= 0.085*t;
      if(t>0.40) y -= 0.29*Math.pow(clamp((t-0.40)/0.60,0,1),1.7);
      // shoulder crease: pull the upper flank out slightly
      if(y>0.02 && Math.abs(x)>0.55) x *= 1.015;
      if(t<-0.55) y -= 0.06*Math.pow(clamp((-t-0.55)/0.45,0,1),2);
      // flatten the top into a low roof/deck line
      if(y>0.06) y = 0.06 + (y-0.06)*0.52;
      // tuck the sills under
      if(y<-0.12) y = -0.12 + (y+0.12)*0.86;
      // flatten the tail into a rear panel instead of a boat tail
      if(z < -1.86) z = -1.86 + (z+1.86)*0.42;
      p.setXYZ(i,x,y,z);
    }
    shell.computeVertexNormals();
    // cheap AO: darken the lower body and the panel bottoms
    const cnt=shell.attributes.position.count;
    const cols=new Float32Array(cnt*3);
    for(let i=0;i<cnt;i++){
      const y=shell.attributes.position.getY(i);
      const k=0.82+0.18*clamp((y+0.34)/0.5,0,1);
      cols[i*3]=k; cols[i*3+1]=k; cols[i*3+2]=k;
    }
    shell.setAttribute('color', new THREE.BufferAttribute(cols,3));
  }
  const paintFlat = paint.clone();          // no vertex colours for add-on panels
  paint.vertexColors = true;
  const shellMesh = new THREE.Mesh(shell, paint);
  shellMesh.position.y = 0.575;
  body.add(shellMesh);

  /* --- greenhouse --- */
  const cab = roundedBox(1.32,0.50,1.92,0.16,12);
  {
    const p=cab.attributes.position;
    for(let i=0;i<p.count;i++){
      let x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      const t=z/0.975;
      const shrink = 1 - 0.46*Math.pow(clamp((t+0.25)/1.25,0,1),1.25);   // raked windscreen
      x*=shrink;
      if(t<-0.55) x*=1-0.16*clamp((-t-0.55)/0.45,0,1);                    // rear screen tuck
      if(y>0.04) y = 0.04 + (y-0.04)*0.72;
      p.setXYZ(i,x,y,z);
    }
    cab.computeVertexNormals();
  }
  const cabMesh = new THREE.Mesh(cab, glass);
  cabMesh.position.set(0,0.905,-0.34);
  body.add(cabMesh);

  // painted roof: same footprint as the greenhouse so it sits perfectly flush
  const roofGeo = cab.clone(); roofGeo.scale(0.99,0.44,0.995); roofGeo.computeVertexNormals();
  const roof = new THREE.Mesh(roofGeo, paintFlat);
  roof.position.set(0,1.030,-0.34); body.add(roof);

  // engine cover / rear deck
  const deck = new THREE.Mesh(roundedBox(1.50,0.16,1.06,0.06,8), paintFlat);
  deck.position.set(0,0.915,-1.34); deck.rotation.x = -0.10; body.add(deck);

  // side intakes
  for(const s2 of [-1,1]){
    const intake=new THREE.Mesh(new THREE.BoxGeometry(0.06,0.26,0.62), dark);
    intake.position.set(s2*0.945,0.62,-0.95); intake.rotation.z=s2*0.06; body.add(intake);
  }
  // hood vents
  for(const s2 of [-1,1]){
    const vent=new THREE.Mesh(new THREE.BoxGeometry(0.30,0.03,0.46), dark);
    vent.position.set(s2*0.42,0.885,1.15); vent.rotation.x=-0.05; body.add(vent);
  }
  // front grille / bumper
  const grille=new THREE.Mesh(new THREE.BoxGeometry(1.05,0.16,0.12), dark);
  grille.position.set(0,0.44,2.21); body.add(grille);

  // front splitter + rear diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.86,0.07,0.62), dark);
  splitter.position.set(0,0.20,2.06); body.add(splitter);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.52,0.18,0.26), dark);
  diffuser.position.set(0,0.24,-1.99); body.add(diffuser);

  // side skirts
  for(const s of [-1,1]){
    const skirt=new THREE.Mesh(new THREE.BoxGeometry(0.10,0.13,2.5), dark);
    skirt.position.set(s*0.96,0.24,-0.05); body.add(skirt);
  }

  // rear wing
  const wing = new THREE.Mesh(roundedBox(1.86,0.09,0.52,0.04,6), dark);
  wing.position.set(0,1.24,-1.84); wing.rotation.x=0.14; body.add(wing);
  for(const s of [-1,1]){
    const sup=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.34,0.18), dark);
    sup.position.set(s*0.70,1.06,-1.84); body.add(sup);
    const plate=new THREE.Mesh(new THREE.BoxGeometry(0.05,0.20,0.50), dark);
    plate.position.set(s*0.90,1.24,-1.84); body.add(plate);
  }

  // mirrors
  for(const s of [-1,1]){
    const arm=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.05,0.05), dark);
    arm.position.set(s*0.86,1.06,0.72); body.add(arm);
    const mir=new THREE.Mesh(roundedBox(0.20,0.09,0.11,0.035,4), paintFlat);
    mir.position.set(s*0.98,1.04,0.70); body.add(mir);
  }

  // lights
  const hlGeo = roundedBox(0.44,0.085,0.14,0.035,4);
  for(const s of [-1,1]){
    const hl=new THREE.Mesh(hlGeo, lampW); hl.position.set(s*0.60,0.585,2.13); hl.rotation.x=-0.12; hl.rotation.z=s*0.10; body.add(hl);
    const tl=new THREE.Mesh(new THREE.BoxGeometry(0.30,0.055,0.04), lampR);
    tl.position.set(s*0.50,0.715,-2.075); body.add(tl);
    // exhaust
    const ex=new THREE.Mesh(new THREE.CylinderGeometry(0.075,0.075,0.16,10), chrome);
    ex.rotation.x=Math.PI/2; ex.position.set(s*0.34,0.34,-2.06); body.add(ex);
  }
  // rear light bar
  const bar=new THREE.Mesh(new THREE.BoxGeometry(0.50,0.030,0.04), lampR);
  bar.position.set(0,0.715,-2.078); body.add(bar);

  // headlight glow sprites
  const glowMat = new THREE.SpriteMaterial({map:shadowTexture(), color:0xfff0cf, transparent:true, opacity:.35, blending:THREE.AdditiveBlending, depthWrite:false});
  for(const s of [-1,1]){
    const sp=new THREE.Sprite(glowMat.clone()); sp.scale.set(1.4,1.4,1);
    sp.position.set(s*0.58,0.62,2.16); body.add(sp);
  }

  /* --- wheels --- */
  const tyreGeo = new THREE.CylinderGeometry(0.435,0.435,0.34,22,1);
  const hubGeo  = new THREE.CylinderGeometry(0.095,0.095,0.34,10,1);
  const discGeo = new THREE.CylinderGeometry(0.225,0.225,0.30,14,1);
  const spokeGeo= new THREE.BoxGeometry(0.055,0.215,0.045);
  const wheels=[];
  for(let i=0;i<4;i++){
    const front = i<2;
    const sx = (i%2===0? -1: 1);
    const wz = front ? 1.45 : -1.47;
    const pivot = new THREE.Group();
    pivot.position.set(sx*0.92, 0.435, wz);
    const spin = new THREE.Group();
    const tyre = new THREE.Mesh(tyreGeo, rubber); tyre.rotation.z=Math.PI/2;
    const disc = new THREE.Mesh(discGeo, rimDark); disc.rotation.z=Math.PI/2;
    const hub  = new THREE.Mesh(hubGeo, rimMat);  hub.rotation.z=Math.PI/2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.30,0.030,6,22), rimMat);
    ring.rotation.y=Math.PI/2; ring.position.x = sx*0.145;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.235,0.022,6,20), rimMat);
    ring2.rotation.y=Math.PI/2; ring2.position.x = sx*0.145;
    spin.add(tyre, disc, hub, ring, ring2);
    for(let k=0;k<6;k++){
      const a=(k/6)*Math.PI*2;
      const sp=new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(sx*0.145, Math.cos(a)*0.165, Math.sin(a)*0.165);
      sp.rotation.x = -a;
      spin.add(sp);
    }
    // brake caliper
    const cal=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.13,0.10), new THREE.MeshStandardMaterial({color:0xb0121c,metalness:.4,roughness:.4}));
    cal.position.set(sx*0.02, 0.10, -0.12); spin.add(cal);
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

    this.wheelSpin += (this.vLong/0.40)*dt;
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
