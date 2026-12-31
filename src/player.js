import * as THREE from '../vendor/three.module.min.js';

/* A small, cheap humanoid for walking around on foot.
   Built from boxes/capsules so it costs almost nothing on a phone. */

export function createPlayer(scene){
  const g = new THREE.Group();
  g.visible = false;

  const skin  = new THREE.MeshStandardMaterial({color:0xd8a273, roughness:0.75});
  const shirt = new THREE.MeshStandardMaterial({color:0x2b3d63, roughness:0.85});
  const jeans = new THREE.MeshStandardMaterial({color:0x1d2534, roughness:0.9});
  const shoe  = new THREE.MeshStandardMaterial({color:0x101010, roughness:0.7});
  const hair  = new THREE.MeshStandardMaterial({color:0x161210, roughness:0.9});

  // torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.20, 0.42, 4, 10), shirt);
  torso.position.y = 1.16; torso.scale.z = 0.78;
  g.add(torso);

  // head + hair
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skin);
  head.position.y = 1.60; head.scale.z = 0.92;
  g.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.129, 14, 8, 0, Math.PI*2, 0, Math.PI*0.55), hair);
  cap.position.y = 1.61;
  g.add(cap);

  // neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.055,0.09,8), skin);
  neck.position.y = 1.475;
  g.add(neck);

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
  g.add(armL, armR);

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
  g.add(legL, legR);

  g.traverse(o=>{ if(o.isMesh){ o.castShadow = false; o.receiveShadow = false; } });
  scene.add(g);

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
      state.phase += dt * (moving ? Math.abs(state.speed)*2.6 : 0);
      const sw = moving ? Math.sin(state.phase) * Math.min(1, Math.abs(state.speed)/3.0) * 0.62 : 0;
      legL.rotation.x =  sw; legR.rotation.x = -sw;
      armL.rotation.x = -sw*0.8; armR.rotation.x = sw*0.8;
      const bob = moving ? Math.abs(Math.sin(state.phase))*0.035 : 0;

      g.position.set(pos.x, bob, pos.z);
      g.rotation.y = state.yaw + Math.PI;
    }
  };
  return state;
}
