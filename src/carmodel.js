import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/meshopt_decoder.module.js';

const SHOW_ROOF = false;   // hardtop still being tuned — ship the open car for now
const WHEEL_R = 0.345;

/* ---------- hardtop: a roof cap over the open cockpit ---------- */
// profile of the roof: [z, topY, halfWidth]; z + is the front of the car
const ROOF_KEYS=[
  [ 0.66,1.105,0.688],
  [ 0.50,1.152,0.706],
  [ 0.30,1.206,0.722],
  [ 0.06,1.240,0.732],
  [-0.18,1.252,0.726],
  [-0.42,1.238,0.706],
  [-0.64,1.206,0.672],
  [-0.86,1.142,0.632],
  [-1.04,1.040,0.598]
];
const BELT_Y = 0.945;

function roofAt(z){
  const k=ROOF_KEYS;
  if(z>=k[0][0]) return k[0];
  if(z<=k[k.length-1][0]) return k[k.length-1];
  let i=0; while(i<k.length-2 && z<k[i+1][0]) i++;
  const t=(k[i][0]-z)/(k[i][0]-k[i+1][0]);
  const t2=t*t*(3-2*t);
  return [z, k[i][1]+(k[i+1][1]-k[i][1])*t2, k[i][2]+(k[i+1][2]-k[i][2])*t2];
}

function buildHardtop(paint){
  const N=26, grp=new THREE.Group();
  const z0=ROOF_KEYS[0][0], z1=ROOF_KEYS[ROOF_KEYS.length-1][0];
  const step=0.04, rings=[];
  for(let z=z0; z>=z1-1e-6; z-=step){
    const [zz,ty,w]=roofAt(Math.max(z1,z));
    const ring=[];
    for(let i=0;i<=N;i++){
      const th=(i/N)*Math.PI;
      const x=w*Math.cos(th);
      const y=BELT_Y+(ty-BELT_Y)*Math.pow(Math.sin(th),0.72);
      ring.push([x,y,zz]);
    }
    rings.push(ring);
  }
  const pos=[], idx=[];
  for(const r of rings) for(const p of r) pos.push(p[0],p[1],p[2]);
  const W=N+1;
  for(let i=0;i<rings.length-1;i++) for(let j=0;j<N;j++){
    const a=i*W+j, b=a+1, c=(i+1)*W+j, d=c+1;
    idx.push(a,c,b, b,c,d);
  }
  // classify: side windows and rear window are glass, the rest is paint
  const roofI=[], glassI=[];
  const glassMat=new THREE.MeshPhysicalMaterial({
    color:0x0a0e16, metalness:1, roughness:.06, clearcoat:1,
    clearcoatRoughness:.02, envMapIntensity:1.6, transparent:true, opacity:.74
  });
  const pa=new THREE.BufferAttribute(new Float32Array(pos),3);
  for(let i=0;i<idx.length;i+=3){
    const j0=idx[i]%W, j1=idx[i+1]%W, j2=idx[i+2]%W;
    const jm=(j0+j1+j2)/3;
    const cx=(pos[idx[i]*3]+pos[idx[i+1]*3]+pos[idx[i+2]*3])/3;
    const cy=(pos[idx[i]*3+1]+pos[idx[i+1]*3+1]+pos[idx[i+2]*3+1])/3;
    const cz=(pos[idx[i]*3+2]+pos[idx[i+1]*3+2]+pos[idx[i+2]*3+2])/3;
    const sideWindow = (jm < 3.2 || jm > N-3.2) && cy < roofAt(cz)[1]-0.05;
    const rearWindow = cz < -0.44 && cy > 1.06 && Math.abs(cx) < 0.48;
    (sideWindow || rearWindow ? glassI : roofI).push(idx[i],idx[i+1],idx[i+2]);
  }
  const mk=(list,mat)=>{
    const g=new THREE.BufferGeometry();
    g.setAttribute('position', pa); g.setIndex(list); g.computeVertexNormals();
    const m=new THREE.Mesh(g,mat); m.castShadow=false; m.receiveShadow=false; grp.add(m); return m;
  };
  mk(roofI, paint);
  mk(glassI, glassMat);
  return grp;
}


// Loads the glTF supercar and returns the same rig interface the procedural
// car exposes: { root, body, wheels:[{pivot, spin, front}] }
export function loadCar(url = './vendor/models/car.glb', opts = {}){
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(url, (gltf) => {
      const src = gltf.scene.children[0] || gltf.scene;
      // the exported model faces -Z; the game drives +Z, so turn it round once here
      src.rotation.y = Math.PI;
      const root = new THREE.Group();
      const body = new THREE.Group();
      body.add(src);
      root.add(body);
      src.updateMatrixWorld(true);

      const wheels = [];
      const defs = [['wheel_fl',true],['wheel_fr',true],['wheel_rl',false],['wheel_rr',false]];
      for(const [name, front] of defs){
        const node = src.getObjectByName(name);
        if(!node) continue;
        const bb = new THREE.Box3().setFromObject(node);
        const c = bb.getCenter(new THREE.Vector3());
        const parent = node.parent;
        parent.updateMatrixWorld(true);
        const pivot = new THREE.Group();
        pivot.position.copy(parent.worldToLocal(c.clone()));
        parent.add(pivot);
        pivot.updateMatrixWorld(true);
        pivot.attach(node);
        const spin = new THREE.Group();
        pivot.add(spin);
        spin.attach(node);
        wheels.push({ pivot, spin, front });
      }

      // paint: the body panel gets our own gloss-red clearcoat
      const paint = new THREE.MeshPhysicalMaterial({
        color: opts.color ?? 0xd41425, metalness:.42, roughness:.20,
        clearcoat:1, clearcoatRoughness:.045, envMapIntensity:1.45
      });
      src.traverse(o=>{
        if(!o.isMesh) return;
        o.castShadow = false; o.receiveShadow = false;
        if(o.name === 'body'){ o.material = paint; return; }
        const m = o.material;
        if(m && m.isMeshStandardMaterial){
          m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 1.0);
          if(m.name === 'Interior_light'){ m.color.setHex(0x15181e); m.roughness = .95; m.metalness = .05; }
        }
      });

      // soft ground shadow
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g2 = cv.getContext('2d');
      const rad = g2.createRadialGradient(64,64,4,64,64,62);
      rad.addColorStop(0,'rgba(0,0,0,0.55)'); rad.addColorStop(.55,'rgba(0,0,0,0.28)'); rad.addColorStop(1,'rgba(0,0,0,0)');
      g2.fillStyle = rad; g2.fillRect(0,0,128,128);
      const shTex = new THREE.CanvasTexture(cv); shTex.colorSpace = THREE.SRGBColorSpace;
      const sh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.0, 5.6),
        new THREE.MeshBasicMaterial({map:shTex, transparent:true, depthWrite:false})
      );
      sh.rotation.x = -Math.PI/2; sh.position.y = 0.012; root.add(sh);

      if(SHOW_ROOF){ const top = buildHardtop(paint); body.add(top); }

      resolve({ root, body, wheels, src, WHEEL_R, paint });
    }, undefined, reject);
  });
}
