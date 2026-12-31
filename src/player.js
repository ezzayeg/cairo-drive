import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';

/* On-foot character: a real rigged, animated human (three.js examples "Vanguard").
   The box humanoid below is only a stand-in until the glTF arrives. */

export function createPlayer(scene){
  const g = new THREE.Group();
  g.visible = false;
  const proxy = new THREE.Group();   // cheap stand-in, hidden once the glTF loads
  g.add(proxy);

  const skin  = new THREE.MeshStandardMaterial({color:0xd8a273, roughness:0.75});
  const shirt = new THREE.MeshStandardMaterial({color:0x2b3d63, roughness:0.85});
  const jeans = new THREE.MeshStandardMaterial({color:0x1d2534, roughness:0.9});
  const shoe  = new THREE.MeshStandardMaterial({color:0x101010, roughness:0.7});
  const hair  = new THREE.MeshStandardMaterial({color:0x161210, roughness:0.9});

  // torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.20, 0.42, 4, 10), shirt);
  torso.position.y = 1.16; torso.scale.z = 0.78;
  proxy.add(torso);

  // head + hair
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skin);
  head.position.y = 1.60; head.scale.z = 0.92;
  proxy.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.132, 14, 8, 0, Math.PI*2, 0, Math.PI*0.62), hair);
  cap.position.y = 1.612;
  proxy.add(cap);
  // face: eyes, brows, nose, ears - small enough to cost nothing but stops the "ball head" read
  const eyeMat = new THREE.MeshStandardMaterial({color:0x14161a, roughness:0.4});
  const eyeGeo = new THREE.SphereGeometry(0.017, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat), eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.045, 1.612, 0.107); eyeR.position.set(0.045, 1.612, 0.107);
  proxy.add(eyeL, eyeR);
  const browGeo = new THREE.BoxGeometry(0.045, 0.010, 0.012);
  const browL = new THREE.Mesh(browGeo, hair), browR = new THREE.Mesh(browGeo, hair);
  browL.position.set(-0.045, 1.637, 0.109); browR.position.set(0.045, 1.637, 0.109);
  proxy.add(browL, browR);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.045, 0.030), skin);
  nose.position.set(0, 1.596, 0.116); g.add(nose);
  const earGeo = new THREE.SphereGeometry(0.026, 8, 6);
  const earL = new THREE.Mesh(earGeo, skin), earR = new THREE.Mesh(earGeo, skin);
  earL.position.set(-0.122, 1.600, 0.005); earR.position.set(0.122, 1.600, 0.005);
  earL.scale.z = 0.6; earR.scale.z = 0.6;
  proxy.add(earL, earR);
  // jaw + collar so the head sits on the body instead of floating on the neck
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.15), skin);
  jaw.position.set(0, 1.512, 0.028); g.add(jaw);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085,0.095,0.05,10), shirt);
  collar.position.y = 1.455; g.add(collar);

  // neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.055,0.09,8), skin);
  neck.position.y = 1.475;
  proxy.add(neck);

  function limb(mat, w, h, d){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
    return m;
  }

  // arms (pivot at shoulder)
  const armL = new THREE.Group(), armR = new THREE.Group();
  const armLm = limb(shirt, 0.11, 0.34, 0.13); armLm.position.y = -0.17;
  const armRm = limb(shirt, 0.11, 0.34, 0.13); armRm.position.y = -0.17;
  const handL = limb(skin, 0.09, 0.11, 0.11); handL.position.y = -0.39;
  const handR = limb(skin, 0.09, 0.11, 0.11); handR.position.y = -0.39;
  armL.add(armLm, handL); armR.add(armRm, handR);
  armL.position.set(-0.255, 1.36, 0);
  armR.position.set( 0.255, 1.36, 0);
  proxy.add(armL, armR);

  // legs (pivot at hip)
  const legL = new THREE.Group(), legR = new THREE.Group();
  const legLm = limb(jeans, 0.145, 0.44, 0.16); legLm.position.y = -0.22;
  const legRm = limb(jeans, 0.145, 0.44, 0.16); legRm.position.y = -0.22;
  const shinL = limb(jeans, 0.13, 0.34, 0.15); shinL.position.y = -0.60;
  const shinR = limb(jeans, 0.13, 0.34, 0.15); shinR.position.y = -0.60;
  const footL = limb(shoe, 0.14, 0.09, 0.26); footL.position.set(0,-0.80,0.05);
  const footR = limb(shoe, 0.14, 0.09, 0.26); footR.position.set(0,-0.80,0.05);
  legL.add(legLm, shinL, footL); legR.add(legRm, shinR, footR);
  legL.position.set(-0.11, 0.90, 0);
  legR.position.set( 0.11, 0.90, 0);
  proxy.add(legL, legR);

  g.traverse(o=>{ if(o.isMesh){ o.castShadow = false; o.receiveShadow = false; } });
  scene.add(g);

  /* real character: rigged glTF with idle / walk / run clips */
  let mixer = null, clip = {}, act = null, rig = null;
  new GLTFLoader().load('./vendor/models/Soldier.glb?v=2', (gltf)=>{
    rig = gltf.scene;
    // the glTF is already authored at human scale in metres (feet at y=0)
    rig.scale.setScalar(1);
    rig.position.y = 0;
    /* civilian clothes: plain dark tee + jeans + skin, no armour texture, nothing shiny */
    const bodyMat = new THREE.MeshStandardMaterial({color:0xffffff, roughness:0.94, metalness:0.0});
    bodyMat.onBeforeCompile = (sh)=>{
      /* tint after skinning: transformed.y is then in metres of the posed body */
      sh.vertexShader = 'varying vec3 vTint;\n' + sh.vertexShader.replace(
        '#include <skinning_vertex>', `#include <skinning_vertex>
        float y = transformed.y;
        vec3 jeans = vec3(0.165, 0.205, 0.330);
        vec3 shirt = vec3(0.300, 0.285, 0.265);
        vec3 skinC = vec3(0.800, 0.620, 0.470);
        vec3 c = mix(jeans, shirt, smoothstep(0.88, 0.97, y));
        c = mix(c, skinC, smoothstep(1.50, 1.56, y));
        vTint = c;`);
      sh.fragmentShader = 'varying vec3 vTint;\n' + sh.fragmentShader.replace(
        '#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = vTint;');
    };
    rig.traverse(o=>{
      if(o.isMesh){
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        if(/visor/i.test(o.name || '') || /visor/i.test((o.material && o.material.name) || '')){
          o.visible = false;                 // helmet visor: gone
        } else {
          o.material = bodyMat;
        }
      }
    });
    g.add(rig);
    proxy.visible = false;
    mixer = new THREE.AnimationMixer(rig);
    for(const c of gltf.animations) clip[c.name] = c;
    const first = clip.Idle || gltf.animations[0];
    if(first){ act = mixer.clipAction(first); act.play(); }
    state.ready = true;
  }, undefined, (e)=>{ console.warn('player model failed, keeping stand-in', e); });

  function play(name, fade){
    if(!mixer || !clip[name]) return;
    const next = mixer.clipAction(clip[name]);
    if(next === act) return;
    next.reset().play();
    if(act) act.crossFadeTo(next, fade, false);
    act = next;
  }

  const pos = new THREE.Vector3();
  const state = {
    group: g,
    pos,
    yaw: 0,
    speed: 0,
    onFoot: false,
    phase: 0,
    radius: 0.42,
    /* place the player next to the car, on the pavement side */
    stepOut(veh){
      const right = new THREE.Vector3(Math.cos(veh.yaw),0,-Math.sin(veh.yaw));
      pos.copy(veh.pos).addScaledVector(right, 1.7);
      pos.y = 0;
      state.yaw = veh.yaw;
      state.speed = 0;
      g.position.copy(pos);
      g.rotation.y = state.yaw + Math.PI;   // model faces -Z
      g.visible = true;
      state.onFoot = true;
    },
    hide(){
      g.visible = false;
      state.onFoot = false;
      state.speed = 0;
    },
    update(dt, input, colliders, worldHalf){
      if(!state.onFoot) return;
      const WALK = 3.1, RUN = 6.4;
      // steer turns the body, throttle walks
      state.yaw += input.steer * dt * 2.6;
      const target = input.throttle > 0.1 ? (input.handbrake ? RUN : WALK) * input.throttle
                   : (input.brake > 0.1 ? -WALK * 0.62 * input.brake : 0);
      state.speed += (target - state.speed) * Math.min(1, dt*7);
      const fwd = new THREE.Vector3(Math.sin(state.yaw),0,Math.cos(state.yaw));
      pos.addScaledVector(fwd, state.speed*dt);

      // keep him out of buildings
      const rad = state.radius;
      for(const c of colliders){
        const dx0=pos.x-c.x, dz0=pos.z-c.z;
        if(Math.abs(dx0) > c.hx+c.hz+rad+2 || Math.abs(dz0) > c.hx+c.hz+rad+2) continue;
        const ca=Math.cos(c.ry), sa=Math.sin(c.ry);
        const lx=dx0*ca - dz0*sa, lz=dx0*sa + dz0*ca;
        const cx=Math.max(-c.hx,Math.min(c.hx,lx)), cz=Math.max(-c.hz,Math.min(c.hz,lz));
        let nx0=lx-cx, nz0=lz-cz;
        let d=Math.hypot(nx0,nz0);
        if(d<1e-4){ nx0 = (Math.sign(lx)||1); nz0 = 0; d=1; }
        if(d<rad){
          const nx=(nx0*ca + nz0*sa)/d, nz=(-nx0*sa + nz0*ca)/d;
          const pen = rad-d;
          pos.x += nx*pen; pos.z += nz*pen;
          state.speed *= 0.4;
        }
      }
      if(worldHalf){
        pos.x = Math.max(-worldHalf, Math.min(worldHalf, pos.x));
        pos.z = Math.max(-worldHalf, Math.min(worldHalf, pos.z));
      }

      // walk cycle
      const moving = Math.abs(state.speed) > 0.25;
      let bob = 0;
      if(rig){
        if(mixer) mixer.update(dt);
        const sp = Math.abs(state.speed);
        if(sp > 4.6) play('Run', 0.18);
        else if(sp > 0.3) play('Walk', 0.18);
        else play('Idle', 0.25);
        if(act && sp > 0.3) act.setEffectiveTimeScale(Math.max(0.55, Math.min(1.5, sp/3.1)));
      } else {
        state.phase += dt * (moving ? Math.abs(state.speed)*2.6 : 0);
        const sw = moving ? Math.sin(state.phase) * Math.min(1, Math.abs(state.speed)/3.0) * 0.62 : 0;
        legL.rotation.x =  sw; legR.rotation.x = -sw;
        armL.rotation.x = -sw*0.8; armR.rotation.x = sw*0.8;
        bob = moving ? Math.abs(Math.sin(state.phase))*0.035 : 0;
      }

      g.position.set(pos.x, bob, pos.z);
      g.rotation.y = state.yaw + Math.PI;
    }
  };
  return state;
}
