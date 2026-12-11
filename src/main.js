import * as THREE from 'three';
import './style.css';

const $ = s => document.querySelector(s);
const maps = [
  {id:'vertex',name:'VERTEX',desc:'Горный комплекс',mode:'bomb',tone:0x8996a3,accent:0x9cb8cc},
  {id:'anubis',name:'ANUBIS',desc:'Древний храм',mode:'bomb',tone:0xb89a73,accent:0xd9b78c},
  {id:'base',name:'MILITARY BASE',desc:'Военная база',mode:'bomb',tone:0x89919a,accent:0xaeb9c4},
  {id:'desert',name:'DESERT TOWN',desc:'Командный бой',mode:'tdm',tone:0xb79a72,accent:0xd6b98a},
  {id:'industrial',name:'INDUSTRIAL ZONE',desc:'Командный бой',mode:'tdm',tone:0x818b93,accent:0xa8b5bd}
];
let mode='bomb', selectedMap='vertex', credits=2450, audioCtx=null, matchRewarded=false;
const defaultInventory=[{id:1,weapon:'STRIKER',skin:'Стандарт',rarity:'Обычный',color:'#55c9e8',equipped:true},{id:2,weapon:'FALCON',skin:'Стандарт',rarity:'Обычный',color:'#e9a64d',equipped:false},{id:3,weapon:'PULSE KNIFE',skin:'Стандарт',rarity:'Обычный',color:'#a7b5c5',equipped:false}];
let inventory=loadInventory(),nextItemId=Math.max(0,...inventory.map(x=>x.id||0))+1;
function loadInventory(){try{const saved=JSON.parse(localStorage.getItem('slz_inventory'));return Array.isArray(saved)&&saved.length?saved:defaultInventory.map(x=>({...x}))}catch{return defaultInventory.map(x=>({...x}))}}
function saveProgress(){localStorage.setItem('slz_inventory',JSON.stringify(inventory));localStorage.setItem('slz_credits',String(credits))}
try{const savedCredits=Number(localStorage.getItem('slz_credits'));if(Number.isFinite(savedCredits)&&savedCredits>=0)credits=savedCredits}catch{}
let scene,camera,renderer,clock,player,world=[],upperFloors=[],upperRamps=[],bots=[],keys={},running=false,paused=false,gameTime=120,ammo=30,reserve=90,hp=100,blue=0,red=0,weapon=0,lastShot=0,reloading=false,bombPlanted=false,plantTimer=0,defuseProgress=0,bombSite='A',playerYaw=0,playerPitch=0,stick={x:0,y:0},lookTouch=null,round=1,weaponAnim=0,moveBob=0,roundEnded=false,fireHeld=false,interactHeld=false;
const weapons=[{name:'STRIKER',mag:30,reserve:90,damage:34,rate:190,color:0x55c9e8},{name:'FALCON',mag:12,reserve:48,damage:52,rate:390,color:0xe9a64d}];

// Short synthesized effects: no external audio files or network requests.
function playSfx(type){
  try{
    const AudioCtor=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtor)return;
    audioCtx ||= new AudioCtor();
    if(audioCtx.state==='suspended')audioCtx.resume();
    const now=audioCtx.currentTime;
    const presets={shoot:[115,.055,'sawtooth',.045],hit:[620,.07,'triangle',.035],damage:[85,.16,'sawtooth',.055],reload:[260,.12,'square',.025],plant:[440,.24,'sine',.04],win:[740,.28,'triangle',.04],empty:[150,.045,'square',.018]};
    const [freq,duration,wave,volume]=presets[type]||presets.hit;
    const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();
    osc.type=wave;osc.frequency.setValueAtTime(freq,now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(35,freq*.55),now+duration);
    gain.gain.setValueAtTime(volume,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
    osc.connect(gain);gain.connect(audioCtx.destination);osc.start(now);osc.stop(now+duration);
  }catch{}
}

function renderMaps(){
  const available=maps.filter(m=>m.mode===mode);
  if(!available.some(m=>m.id===selectedMap))selectedMap=available[0].id;
  $('#mapGrid').innerHTML=available.map(m=>`<button class="map-card ${m.id===selectedMap?'selected':''}" data-map="${m.id}"><span class="map-no">MAP / 0${maps.indexOf(m)+1}</span><b>${m.name}</b><small>${m.desc}</small></button>`).join('');
  document.querySelectorAll('.map-card').forEach(b=>b.onclick=()=>{selectedMap=b.dataset.map;renderMaps()});
}
function showTab(tab){
  ['play','inventory','cases'].forEach(t=>{$('#'+t+'Panel').classList.toggle('hidden',t!==tab);document.querySelector(`[data-tab="${t}"]`).classList.toggle('active',t===tab)});
}
renderMaps();
renderInventory(); $('#credits').textContent=credits.toLocaleString('ru-RU');
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
document.querySelectorAll('.mode').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('.mode').forEach(x=>x.classList.toggle('selected',x===b));renderMaps()});
$('#playBtn').onclick=()=>showTab('play');
function renderInventory(){
  $('#inventoryList').innerHTML=inventory.map(item=>`<button class="inventory-item rarity-${item.rarityKey||'common'} ${item.equipped?'equipped':''}" data-item="${item.id}"><span class="weapon-art" style="color:${item.color||'#55c9e8'}">✦</span><span class="item-copy"><b>${item.weapon} · ${item.skin}</b><small>${item.rarity}${item.equipped?' · ЭКИПИРОВАНО':' · Нажми, чтобы экипировать'}</small></span><span class="equip-state">${item.equipped?'✓':'ЭКИП.'}</span></button>`).join('');
  $('#inventoryList').querySelectorAll('[data-item]').forEach(button=>button.onclick=()=>{const id=Number(button.dataset.item);const chosen=inventory.find(x=>x.id===id);if(!chosen)return;inventory=inventory.map(x=>({...x,equipped:x.id===id}));saveProgress();renderInventory();});
}
function rollSkin(){
  const r=Math.random()*100;let rarity;
  if(r<1){rarity={name:'Легендарный',key:'legendary',color:'#ffbd4a',skins:['SOLAR FLARE','GOLDEN CIRCUIT']};}
  else if(r<5){rarity={name:'Эпический',key:'epic',color:'#c58aff',skins:['VIOLET PULSE','PHANTOM GRID']};}
  else if(r<15){rarity={name:'Редкий',key:'rare',color:'#54a9ff',skins:['ARCTIC FALCON','NEON STRIKER']};}
  else if(r<40){rarity={name:'Необычный',key:'uncommon',color:'#65d6a5',skins:['EMBER STRIKER','URBAN CAMO']};}
  else{rarity={name:'Обычный',key:'common',color:'#aab7c5',skins:['DUST FALCON','FIELD STRIKER']};}
  const weapon=Math.random()<.5?'STRIKER':'FALCON';
  return {id:nextItemId++,weapon,skin:rarity.skins[Math.floor(Math.random()*rarity.skins.length)],rarity:rarity.name,rarityKey:rarity.key,color:rarity.color,equipped:false};
}
$('#openCase').onclick=()=>{
  if(credits<500){$('#caseResult').textContent='Недостаточно игровых кредитов.';return;}
  credits-=500;const item=rollSkin();inventory.push(item);saveProgress();$('#credits').textContent=credits.toLocaleString('ru-RU');renderInventory();
  $('#caseResult').innerHTML=`<div class="case-result rarity-${item.rarityKey}"><span class="result-glow">✦</span><b>${item.weapon} · ${item.skin}</b><small>${item.rarity.toUpperCase()} · ПРЕДМЕТ ДОБАВЛЕН В АРСЕНАЛ</small></div>`;
};
$('#startBtn').onclick=startGame;
$('#againBtn').onclick=()=>{cleanup();startGame()};
$('#menuBtn').onclick=()=>{cleanup();$('#game').classList.add('hidden');$('#menu').classList.remove('hidden')};
$('#pauseBtn').onclick=()=>{paused=true;$('#pauseOverlay').classList.remove('hidden')};
$('#resumeBtn').onclick=()=>{paused=false;$('#pauseOverlay').classList.add('hidden')};
$('#exitBtn').onclick=()=>{$('#menuBtn').click()};

function mat(color,rough=.85){return new THREE.MeshStandardMaterial({color,roughness:rough})}
function box(x,y,z,sx,sy,sz,color,solid=true){const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat(color));m.position.set(x,y,z);scene.add(m);if(solid)world.push({x,z,hx:sx/2,hz:sz/2,mesh:m});return m}
function buildMap(){
  const cfg=maps.find(m=>m.id===selectedMap), base=cfg.tone;
  scene.background=new THREE.Color(0x89939a);scene.fog=new THREE.Fog(0x89939a,24,75);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(66,66),mat(base));floor.rotation.x=-Math.PI/2;floor.position.y=-.12;scene.add(floor);
  const grid=new THREE.GridHelper(66,33,0x35414b,0x65727c);grid.position.y=-.1;scene.add(grid);
  const wall=cfg.id==='anubis'?0x806b54:0x59636d, trim=cfg.accent;
  for(let i=-16;i<=16;i+=4){box(i,1.5,-18,3.8,3,0.5,wall);box(i,1.5,18,3.8,3,.5,wall);box(-18,1.5,i,.5,3,3.8,wall);box(18,1.5,i,.5,3,3.8,wall)}
  const blocks=[[-11,-11,6,5],[-3,-12,5,3],[8,-12,7,4],[12,-5,4,6],[-12,-3,4,7],[-5,-4,6,4],[3,-5,5,6],[-12,7,6,5],[-4,9,5,4],[4,7,7,4],[12,11,5,5],[-1,1,4,4],[9,1,4,3],[-8,2,4,3]];
  blocks.forEach(([x,z,w,d],i)=>{
    const h=i%3===0?2.8:1.8;
    box(x,h/2,z,w,h,d,wall);
    const deckY=h+2.35;
    const deck=new THREE.Mesh(new THREE.BoxGeometry(w,d,.22),mat(i%2?0x687987:0x7d8992));
    deck.position.set(x,deckY,z);scene.add(deck);
    upperFloors.push({x,z,hx:w/2,hz:d/2,y:deckY+.11});
    for(const side of [-1,1]){
      const a=new THREE.Mesh(new THREE.BoxGeometry(w,.18,.18),mat(trim));a.position.set(x,deckY+.65,z+side*(d/2-.08));scene.add(a);
      const b=new THREE.Mesh(new THREE.BoxGeometry(.18,.18,d),mat(trim));b.position.set(x+side*(w/2-.08),deckY+.65,z);scene.add(b);
    }
    const rampLen=Math.max(3.2,d*.8),rampX=x+w*.28,rampZ=z+d*.18;
    const ramp=new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.4,w*.55),.22,rampLen),mat(0x9aa6ad));
    ramp.position.set(rampX,deckY/2,rampZ);ramp.rotation.x=-Math.atan2(deckY,rampLen);scene.add(ramp);
    upperRamps.push({x:rampX,z:rampZ,hx:Math.min(1.6,w*.4),hz:rampLen/2,topY:deckY+.11});
    if(i%2===0)box(x+1.1,.65,z+1,1.1,1.3,1,0x4b555e);
  });
  for(let i=0;i<18;i++){const x=((i*13)%29)-14,z=((i*17)%27)-13;if(Math.abs(x)<4&&Math.abs(z)<4)continue;box(x,.45,z,1.2,.9,1.2,i%2?0x68737c:0x454f59)}
  if(cfg.id==='anubis'){for(let x of [-14,-9,9,14])for(let z of [-14,14]){const p=new THREE.Mesh(new THREE.CylinderGeometry(.55,.7,4,8),mat(0xc5a77e));p.position.set(x,2,z);scene.add(p)}}
  else if(cfg.id==='vertex'){for(let i=0;i<7;i++){const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(1.4+(i%3)*.4),mat(0x687985));rock.position.set(-15+i*5,1.1,((i*7)%23)-11);scene.add(rock)}}
  else if(cfg.id==='industrial'){for(let x of [-12,12]){const tank=new THREE.Mesh(new THREE.CylinderGeometry(2,2,4,16),mat(0x687e8b));tank.position.set(x,2,0);scene.add(tank)}}
  else if(cfg.id==='desert'){for(let x of [-13,13])for(let z of [-10,10]){const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.18,.28,3,8),mat(0x765437));trunk.position.set(x,1.5,z);scene.add(trunk);const crown=new THREE.Mesh(new THREE.SphereGeometry(1.3,8,6),mat(0x547b4c));crown.position.set(x,3.2,z);scene.add(crown)}}
  else {const helipad=new THREE.Mesh(new THREE.CylinderGeometry(4,4,.12,32),mat(0x343e48));helipad.position.set(0,.02,-13);scene.add(helipad)}
  addMarker(-12,-12,'A',0xff4545);addMarker(12,12,'B',0xff4545);addMarker(-14,14,'T',0xffb33e);addMarker(14,-14,'CT',0x398dff);
}
function addMarker(x,z,label,color){const pad=new THREE.Mesh(new THREE.CylinderGeometry(2.2,2.2,.12,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.35}));pad.position.set(x,.02,z);scene.add(pad);const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:textTexture(label,color),transparent:true}));sprite.position.set(x,2.6,z);sprite.scale.set(2,1,1);scene.add(sprite)}
function textTexture(txt,color){const c=document.createElement('canvas');c.width=256;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle='#07101bcc';ctx.fillRect(0,0,256,128);ctx.strokeStyle='#'+color.toString(16).padStart(6,'0');ctx.lineWidth=8;ctx.strokeRect(4,4,248,120);ctx.fillStyle='#fff';ctx.font='bold 80px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(txt,128,65);const t=new THREE.CanvasTexture(c);return t}
function createBot(team,i){
  const g=new THREE.Group(),uniform=mat(team===0?0x245d83:0x8c4b2d),dark=mat(0x202a32),skin=mat(0xb98f72),helmetMat=mat(team===0?0x183f5c:0x61351f);
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.34,.62,4,8),uniform);torso.position.y=1.05;g.add(torso);
  const vest=new THREE.Mesh(new THREE.BoxGeometry(.58,.55,.3),dark);vest.position.set(0,1.1,-.03);g.add(vest);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.22,12,10),skin);head.position.y=1.62;g.add(head);
  const helmet=new THREE.Mesh(new THREE.SphereGeometry(.25,12,8,0,Math.PI*2,0,Math.PI*.55),helmetMat);helmet.position.y=1.72;g.add(helmet);
  for(const side of [-1,1]){const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.105,.42,3,6),uniform);arm.position.set(side*.39,1.12,-.05);arm.rotation.z=side*-.22;g.add(arm);const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.13,.5,3,6),dark);leg.position.set(side*.17,.38,0);g.add(leg)}
  const gun=new THREE.Group();const activeSkin=inventory.find(x=>x.equipped&&x.weapon===weapons[weapon].name);const skinColor=activeSkin?.color?new THREE.Color(activeSkin.color):new THREE.Color(0x252b30);const receiver=new THREE.Mesh(new THREE.BoxGeometry(.14,.14,.65),new THREE.MeshStandardMaterial({color:skinColor,metalness:.45,roughness:.38}));gun.add(receiver);const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.32,7),mat(0x15191d));barrel.rotation.x=Math.PI/2;barrel.position.z=-.42;gun.add(barrel);gun.position.set(.32,1.15,-.34);g.add(gun);
  scene.add(g);const a=(i*2.4)+(team?1.5:0);g.position.set(Math.cos(a)*13,0,Math.sin(a)*13);return {group:g,team,hp:100,shot:0,think:0,dir:new THREE.Vector3(Math.cos(a),0,Math.sin(a)),alive:true,phase:Math.random()*6};
}
function startGame(){
  $('#menu').classList.add('hidden');$('#game').classList.remove('hidden');$('#pauseOverlay').classList.add('hidden');$('#resultOverlay').classList.add('hidden');
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(76,innerWidth/innerHeight,.1,100);renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=false;$('#game').prepend(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xdcecff,0x3b4146,2));const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(-8,18,7);scene.add(sun);
  world=[];upperFloors=[];upperRamps=[];bots=[];buildMap();player=new THREE.Group();player.position.set(0,0,14);scene.add(player);camera.position.set(0,1.65,0);player.add(camera);
  // first-person weapon model
  const gun=new THREE.Group();
  const darkMetal=mat(0x202830), polymer=mat(0x303b45), sleeve=mat(0x243b4b), glove=mat(0x263039);
  // Forearms and gloves stay attached to the camera for a simple first-person rig.
  for(const side of [-1,1]){
    const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.105,.48,4,8),sleeve);arm.position.set(side*.43,-.43,-.48);arm.rotation.z=side*-.42;gun.add(arm);
    const hand=new THREE.Mesh(new THREE.BoxGeometry(.19,.16,.22),glove);hand.position.set(side*.36,-.31,-.78);gun.add(hand);
  }
  const receiver=new THREE.Mesh(new THREE.BoxGeometry(.22,.19,.78),mat(weapons[weapon].color));receiver.position.set(.28,-.23,-.68);gun.add(receiver);
  const upper=new THREE.Mesh(new THREE.BoxGeometry(.12,.08,.54),darkMetal);upper.position.set(.28,-.105,-.66);gun.add(upper);
  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.56,10),darkMetal);barrel.rotation.x=Math.PI/2;barrel.position.set(.28,-.2,-1.22);gun.add(barrel);
  const stock=new THREE.Mesh(new THREE.BoxGeometry(.16,.18,.32),polymer);stock.position.set(.28,-.27,-.18);gun.add(stock);
  const mag=new THREE.Mesh(new THREE.BoxGeometry(.13,.28,.18),polymer);mag.position.set(.28,-.43,-.62);gun.add(mag);
  const sight=new THREE.Mesh(new THREE.BoxGeometry(.07,.08,.12),darkMetal);sight.position.set(.28,-.08,-.53);gun.add(sight);
  const muzzleLight=new THREE.PointLight(0xffc36a,0,3);muzzleLight.position.set(.28,-.2,-1.48);gun.add(muzzleLight);camera.userData.muzzleLight=muzzleLight;
  camera.add(gun);camera.userData.gun=gun;
  for(let i=0;i<5;i++){bots.push(createBot(1,i));bots.push(createBot(0,i+5))}
  clock=new THREE.Clock();gameTime=mode==='bomb'?150:180;ammo=weapons[weapon].mag;reserve=weapons[weapon].reserve;hp=100;blue=0;red=0;bombPlanted=false;plantTimer=0;defuseProgress=0;bombSite='A';round=1;roundEnded=false;matchRewarded=false;weaponAnim=0;moveBob=0;fireHeld=false;interactHeld=false;running=true;paused=false;playerYaw=0;playerPitch=0;
  updateHud();renderer.setAnimationLoop(tick);
}
function cleanup(){running=false;if(renderer){renderer.setAnimationLoop(null);renderer.dispose();renderer.domElement.remove()}if(scene){scene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material.dispose()}})}scene=null;renderer=null}
function updateHud(){$('#hp').textContent=hp;$('#ammo').textContent=ammo;$('#reserve').textContent=reserve;$('#weaponName').textContent=weapons[weapon].name;$('#blueScore').textContent=blue;$('#redScore').textContent=red;$('#roundInfo').textContent=`${mode==='bomb'?'РАУНД '+round:'МАТЧ'} · ${Math.max(0,Math.floor(gameTime/60)).toString().padStart(2,'0')}:${Math.floor(gameTime%60).toString().padStart(2,'0')}`;if(mode==='bomb'&&!bombPlanted)$('#objective').textContent='ТОЧКИ A / B · НАЙДИ МЕСТО ДЛЯ БОМБЫ';else if(mode==='tdm')$('#objective').textContent='ЦЕЛЬ: 30 УСТРАНЕНИЙ · ПЕРВАЯ КОМАНДА ДО 30 ПОБЕЖДАЕТ' }
function surfaceHeight(x,z){
  let height=0;
  for(const ramp of upperRamps){
    if(Math.abs(x-ramp.x)<ramp.hx&&Math.abs(z-ramp.z)<ramp.hz){
      const progress=Math.max(0,Math.min(1,(z-(ramp.z-ramp.hz))/(2*ramp.hz)));
      height=Math.max(height,progress*ramp.topY);
    }
  }
  for(const deck of upperFloors){
    if(Math.abs(x-deck.x)<deck.hx-.25&&Math.abs(z-deck.z)<deck.hz-.25&&height>deck.y-.8)height=deck.y;
  }
  return height;
}
function movePlayer(dt){
  const forward=new THREE.Vector3(-Math.sin(playerYaw),0,-Math.cos(playerYaw)),right=new THREE.Vector3(Math.cos(playerYaw),0,-Math.sin(playerYaw));
  const v=forward.clone().multiplyScalar(-stick.y).add(right.multiplyScalar(stick.x));if(v.length()>1)v.normalize();
  const speed=5.5*dt,nx=player.position.x+v.x*speed,nz=player.position.z+v.z*speed;
  if(!collides(nx,player.position.z))player.position.x=nx;if(!collides(player.position.x,nz))player.position.z=nz;
  const targetY=surfaceHeight(player.position.x,player.position.z);
  player.position.y=THREE.MathUtils.damp(player.position.y,targetY,12,dt);
  camera.rotation.order='YXZ';camera.rotation.y=0;camera.rotation.x=playerPitch;player.rotation.y=playerYaw;
}
function collides(x,z){return world.some(o=>Math.abs(x-o.x)<o.hx+.42&&Math.abs(z-o.z)<o.hz+.42)}
function tick(){
  if(!running||paused)return;
  const dt=Math.min(clock.getDelta(),.04);gameTime-=dt;
  if(gameTime<=0){finishMatch(mode==='bomb'&&!bombPlanted?'СПЕЦНАЗ ПОБЕДИЛ · ВРЕМЯ ВЫШЛО':undefined);return}
  movePlayer(dt);updateBots(dt);animateWeapon(dt);
  if(fireHeld)shoot();
  if(mode==='bomb'&&bombPlanted){
    plantTimer-=dt;
    const siteX=bombSite==='A'?-12:12,siteZ=siteX;
    const atSite=Math.hypot(player.position.x-siteX,player.position.z-siteZ)<3.2;
    if(interactHeld&&atSite){defuseProgress+=dt;$('#objective').textContent=`ОБЕЗВРЕЖИВАНИЕ · ${Math.min(100,Math.floor(defuseProgress/4.5*100))}%`;if(defuseProgress>=4.5){bombPlanted=false;finishMatch('СПЕЦНАЗ ПОБЕДИЛ · БОМБА ОБЕЗВРЕЖЕНА');return}}
    else if(defuseProgress>0){defuseProgress=0;$('#objective').textContent=`БОМБА НА ${bombSite} · ЗАЩИТИ ЕЁ`}
    if(plantTimer<=0){finishMatch('ТЕРРОРИСТЫ ПОБЕДИЛИ · БОМБА ВЗОРВАЛАСЬ');return}
  }
  updateHud();drawRadar();renderer.render(scene,camera);
}
function animateWeapon(dt){
  const gun=camera?.userData.gun;if(!gun)return;
  const moving=Math.min(1,Math.hypot(stick.x,stick.y));moveBob+=dt*(moving?11:3);
  const targetX=moving?Math.sin(moveBob)*.018:0,targetY=moving?Math.abs(Math.cos(moveBob))*.018:0;
  weaponAnim=Math.max(0,weaponAnim-dt*3.4);
  gun.position.x=targetX;gun.position.y=targetY-(reloading?.07:0)-weaponAnim*.035;
  gun.rotation.x=(reloading?-.55:0)-weaponAnim*.12;gun.rotation.z=targetX*2+(reloading?.18:0);
  if(camera.userData.muzzleLight)camera.userData.muzzleLight.intensity=weaponAnim>.72?2.8:0;
}

function drawRadar(){
  const canvas=$('#radar');if(!canvas||!player)return;const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,cx=w/2,cy=h/2,scale=3.0;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='rgba(4,12,20,.82)';ctx.beginPath();ctx.arc(cx,cy,73,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='rgba(150,190,215,.35)';ctx.lineWidth=1;for(const r of [24,48,70]){ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke()}
  ctx.beginPath();ctx.moveTo(cx,8);ctx.lineTo(cx,142);ctx.moveTo(8,cy);ctx.lineTo(142,cy);ctx.stroke();
  const ca=Math.cos(playerYaw),sa=Math.sin(playerYaw);
  for(const b of bots){if(!b.alive)continue;const dx=b.group.position.x-player.position.x,dz=b.group.position.z-player.position.z;const rx=(dx*ca-dz*sa)*scale,rz=(dx*sa+dz*ca)*scale;if(Math.hypot(rx,rz)>68)continue;ctx.fillStyle=b.team===0?'#55baff':'#ffad42';ctx.beginPath();ctx.arc(cx+rx,cy+rz,4,0,Math.PI*2);ctx.fill()}
  ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(cx,cy-6);ctx.lineTo(cx-4,cy+5);ctx.lineTo(cx+4,cy+5);ctx.closePath();ctx.fill();
}

function nearestEnemy(bot){
  let best=null,bestDist=Infinity;
  if(bot.team===1){
    const d=Math.hypot(player.position.x-bot.group.position.x,player.position.z-bot.group.position.z);
    if(d<bestDist){best={kind:'player',object:player};bestDist=d}
  }
  for(const other of bots){
    if(!other.alive||other.team===bot.team)continue;
    const d=Math.hypot(other.group.position.x-bot.group.position.x,other.group.position.z-bot.group.position.z);
    if(d<bestDist){best={kind:'bot',object:other};bestDist=d}
  }
  return best?{...best,distance:bestDist}:null;
}
function damageBot(bot,amount){
  if(!bot.alive)return;
  bot.hp-=amount;
  if(bot.hp<=0){bot.alive=false;scene.remove(bot.group);if(bot.team===1)blue++;else red++;if(mode==='tdm')bot.respawnAt=performance.now()+2800;updateHud();
    if(mode==='tdm'&&(blue>=30||red>=30))finishMatch(blue>red?'ПОБЕДА СПЕЦНАЗА':'ПОБЕДА ТЕРРОРИСТОВ');
    if(mode==='bomb'&&bots.filter(b=>b.alive&&b.team===1).length===0)finishMatch('СПЕЦНАЗ ПОБЕДИЛ · ПРОТИВНИКИ УСТРАНЕНЫ');
    if(mode==='bomb'&&bots.filter(b=>b.alive&&b.team===0).length===0)finishMatch('ТЕРРОРИСТЫ ПОБЕДИЛИ · СПЕЦНАЗ УСТРАНЁН');
  }
}
function updateBots(dt){
  for(const b of bots){
    if(!b.alive){if(mode==='tdm'&&b.respawnAt&&performance.now()>=b.respawnAt){const a=Math.random()*Math.PI*2;b.group.position.set(Math.cos(a)*13,0,Math.sin(a)*13);b.hp=100;b.alive=true;b.respawnAt=0;scene.add(b.group)}else continue}
    const target=nearestEnemy(b);if(!target)continue;
    const tx=target.object.position.x,tz=target.object.position.z;
    const dx=tx-b.group.position.x,dz=tz-b.group.position.z,dist=Math.hypot(dx,dz);
    b.think-=dt;
    if(b.think<=0){
      b.think=.18+Math.random()*.22;
      b.dir.set(dx,0,dz).normalize();
      if(dist>5){
        const speed=(b.team===0?2.15:1.9)*dt;
        const nx=b.group.position.x+b.dir.x*speed,nz=b.group.position.z+b.dir.z*speed;
        if(!collides(nx,b.group.position.z))b.group.position.x=nx;
        if(!collides(b.group.position.x,nz))b.group.position.z=nz;
      }
      b.group.rotation.y=Math.atan2(-b.dir.x,-b.dir.z);
    }
    const botFloor=surfaceHeight(b.group.position.x,b.group.position.z);
    b.group.position.y=THREE.MathUtils.damp(b.group.position.y,botFloor,9,dt);
    if(dist<20&&Math.abs((b.group.position.y+1.1)-(target.object.position.y+1.1))<2.8&&performance.now()-b.shot>1050+Math.random()*450){
      b.shot=performance.now();
      const accuracy=Math.max(.12,.48-dist*.015);
      if(Math.random()<accuracy){
        if(target.kind==='player'){
          hp=Math.max(0,hp-7);playSfx('damage');$('#hp').textContent=hp;
          if(hp<=0){finishMatch('ТЫ ПРОИГРАЛ · ТЕБЯ УСТРАНИЛИ');return}
        }else damageBot(target.object,22);
      }
    }
  }
}
function shoot(){
  if(!running||paused||reloading)return;
  const w=weapons[weapon];if(ammo<=0){playSfx('empty');reload();return}
  const now=performance.now();if(now-lastShot<w.rate)return;lastShot=now;ammo--;
  const from=camera.getWorldDirection(new THREE.Vector3());
  const origin=camera.getWorldPosition(new THREE.Vector3());let target=null,best=Infinity;
  for(const b of bots){
    if(!b.alive||b.team!==1)continue;
    const to=b.group.position.clone().add(new THREE.Vector3(0,1.05,0)).sub(origin);
    const d=to.length(),angle=from.angleTo(to.normalize());
    if(angle<.075&&d<best){best=d;target=b}
  }
  if(target){damageBot(target,w.damage);playSfx('hit');$('#objective').dataset.hit='1';$('#crosshair').classList.add('hit');setTimeout(()=>{delete $('#objective').dataset.hit;$('#crosshair').classList.remove('hit')},150)}weaponAnim=1;
  const gun=camera.userData.gun;
  if(gun){gun.position.z=-.49;gun.rotation.x=-.08;setTimeout(()=>{if(camera?.userData.gun){camera.userData.gun.position.z=0;camera.userData.gun.rotation.x=0}},85)}
  playSfx('shoot');playerPitch=Math.max(-1.15,playerPitch-.012);updateHud();
}
function reload(){if(reloading||ammo===weapons[weapon].mag||reserve<=0)return;playSfx('reload');reloading=true;weaponAnim=1;$('#reloadBtn').style.opacity='.4';setTimeout(()=>{if(!running)return;const need=weapons[weapon].mag-ammo,load=Math.min(need,reserve);ammo+=load;reserve-=load;reloading=false;$('#reloadBtn').style.opacity='1';updateHud()},1450)}
function switchWeapon(){weapon=(weapon+1)%weapons.length;ammo=weapons[weapon].mag;reserve=weapons[weapon].reserve;updateHud()}
function interact(){
  if(mode!=='bomb'||!running)return;
  const da=Math.hypot(player.position.x+12,player.position.z+12),db=Math.hypot(player.position.x-12,player.position.z-12);
  if(!bombPlanted&&Math.min(da,db)<3.2){bombPlanted=true;playSfx('plant');bombSite=da<db?'A':'B';plantTimer=40;defuseProgress=0;$('#objective').textContent=`БОМБА УСТАНОВЛЕНА НА ${bombSite} · УДЕРЖИВАЙ E ДЛЯ ОБЕЗВРЕЖИВАНИЯ`}
}
function finishMatch(msg){if(matchRewarded)return;matchRewarded=true;playSfx('win');running=false;fireHeld=false;interactHeld=false;renderer?.setAnimationLoop(null);$('#resultTitle').textContent=msg|| (blue>red?'ПОБЕДА':'МАТЧ ОКОНЧЕН');$('#resultText').textContent=`Счёт: спецназ ${blue} : ${red} террористы`;$('#resultOverlay').classList.remove('hidden');credits+=blue*25+(msg&&msg.includes('ПОБЕД')?250:0);saveProgress();$('#credits').textContent=credits.toLocaleString('ru-RU')}
$('#fireBtn').addEventListener('pointerdown',e=>{e.preventDefault();fireHeld=true;shoot()});
['pointerup','pointercancel','pointerleave'].forEach(ev=>$('#fireBtn').addEventListener(ev,()=>fireHeld=false));
$('#reloadBtn').onclick=reload;$('#switchBtn').onclick=switchWeapon;
$('#interactBtn').addEventListener('pointerdown',e=>{e.preventDefault();interact();interactHeld=true});
['pointerup','pointercancel','pointerleave'].forEach(ev=>$('#interactBtn').addEventListener(ev,()=>{interactHeld=false}));
const stickArea=$('#stickArea'),stickEl=$('#stick');
stickArea.addEventListener('pointerdown',e=>{stickArea.setPointerCapture(e.pointerId);updateStick(e)});
stickArea.addEventListener('pointermove',e=>{if(e.buttons||e.pressure>0)updateStick(e)});
function updateStick(e){const r=stickArea.getBoundingClientRect(),x=e.clientX-(r.left+r.width/2),y=e.clientY-(r.top+r.height/2),len=Math.hypot(x,y),k=Math.min(1,48/Math.max(1,len));stick.x=x/r.width*2*k;stick.y=y/r.height*2*k;stickEl.style.transform=`translate(${x*k}px,${y*k}px)`}
function resetStick(){stick={x:0,y:0};stickEl.style.transform='translate(0,0)'}
stickArea.addEventListener('pointerup',resetStick);stickArea.addEventListener('pointercancel',resetStick);
$('#game').addEventListener('pointerdown',e=>{if(e.target.closest('button')||e.target===stickArea||e.target.closest('#controls'))return;lookTouch={x:e.clientX,y:e.clientY,id:e.pointerId}});
$('#game').addEventListener('pointermove',e=>{if(!lookTouch||lookTouch.id!==e.pointerId)return;const dx=e.clientX-lookTouch.x,dy=e.clientY-lookTouch.y;lookTouch={x:e.clientX,y:e.clientY,id:e.pointerId};playerYaw-=dx*.006;playerPitch=Math.max(-1.15,Math.min(1.15,playerPitch-dy*.0045))});
$('#game').addEventListener('pointerup',e=>{if(lookTouch?.id===e.pointerId)lookTouch=null});
addEventListener('keydown',e=>{if(e.code==='KeyW')stick.y=-1;if(e.code==='KeyS')stick.y=1;if(e.code==='KeyA')stick.x=-1;if(e.code==='KeyD')stick.x=1;if(e.code==='Space')shoot();if(e.code==='KeyR')reload();if(e.code==='KeyE'){interact();interactHeld=true}});
addEventListener('keyup',e=>{if(['KeyW','KeyS'].includes(e.code))stick.y=0;if(['KeyA','KeyD'].includes(e.code))stick.x=0;if(e.code==='KeyE')interactHeld=false;if(e.code==='Space')fireHeld=false});
addEventListener('blur',()=>{fireHeld=false;interactHeld=false;lookTouch=null;resetStick();if(running&&!paused){paused=true;$('#pauseOverlay').classList.remove('hidden')}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running&&!paused){paused=true;fireHeld=false;interactHeld=false;resetStick();$('#pauseOverlay').classList.remove('hidden')}});
addEventListener('resize',()=>{if(camera&&renderer){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}});
