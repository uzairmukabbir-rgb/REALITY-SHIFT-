const express=require("express"),http=require("http"),path=require("path"),fs=require("fs"),crypto=require("crypto"),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken");
const {Server}=require("socket.io");
const app=express(),server=http.createServer(app),io=new Server(server);
const PORT=process.env.PORT||3000,OWNER_EMAIL=(process.env.OWNER_EMAIL||"uzair.mukabir@gmail.com").toLowerCase(),OWNER_SETUP_KEY=process.env.OWNER_SETUP_KEY;
const dir=path.join(__dirname,"data"),dbFile=path.join(dir,"users.json"),secretFile=path.join(dir,"jwt-secret.txt");
fs.mkdirSync(dir,{recursive:true});
// Keep the signing key stable across local restarts so existing login tokens remain valid.
let JWT_SECRET=process.env.JWT_SECRET;
if(!JWT_SECRET){if(fs.existsSync(secretFile))JWT_SECRET=fs.readFileSync(secretFile,"utf8").trim();else{JWT_SECRET=crypto.randomBytes(48).toString("hex");fs.writeFileSync(secretFile,JWT_SECRET,{mode:0o600,flag:"wx"});}}
if(!JWT_SECRET){console.error("JWT_SECRET is empty.");process.exit(1)}
if(!fs.existsSync(dbFile))fs.writeFileSync(dbFile,'{"users":[]}',{mode:0o600});
const read=()=>JSON.parse(fs.readFileSync(dbFile,"utf8")),write=db=>{const t=dbFile+".tmp";fs.writeFileSync(t,JSON.stringify(db,null,2),{mode:0o600});fs.renameSync(t,dbFile)};
const safe=u=>({id:u.id,name:u.name,email:u.email,role:u.role,banned:!!u.banned,banReason:u.banReason||""}),token=u=>jwt.sign({sub:u.id},JWT_SECRET,{expiresIn:"7d"});
function auth(req,res,next){try{const d=jwt.verify((req.headers.authorization||"").replace(/^Bearer\s+/i,""),JWT_SECRET),u=read().users.find(x=>x.id===d.sub);if(!u)return res.status(403).json({error:"Account unavailable"});if(u.banned)return res.status(403).json({error:"Account banned",banReason:u.banReason||"No reason provided"});req.user=u;next()}catch{return res.status(401).json({error:"Please log in again"})}}
const owner=(req,res,next)=>req.user.role==="owner"?next():res.status(403).json({error:"Owner access required"});
app.use(express.json({limit:"20kb"}));app.use(express.static(path.join(__dirname,"public")));
app.get("/api/health",(_,res)=>res.json({ok:true,game:"REALITY SHIFT"}));
app.post("/api/register",async(req,res)=>{try{
 const name=String(req.body.name||"").trim().slice(0,24),email=String(req.body.email||"").trim().toLowerCase(),password=String(req.body.password||""),key=String(req.body.ownerSetupKey||"");
 if(name.length<2||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10)return res.status(400).json({error:"Enter a name, valid email and password of at least 10 characters"});
 const db=read();if(db.users.some(u=>u.email===email))return res.status(409).json({error:"Email already registered"});
 const isOwner=email===OWNER_EMAIL;if(isOwner&&(!OWNER_SETUP_KEY||key!==OWNER_SETUP_KEY))return res.status(403).json({error:"Owner setup key is required"});
 const u={id:crypto.randomUUID(),name,email,passwordHash:await bcrypt.hash(password,12),role:isOwner?"owner":"player",banned:false};
 db.users.push(u);write(db);res.status(201).json({token:token(u),user:safe(u)});
 }catch(e){console.error(e);res.status(500).json({error:"Registration failed"})}});
app.post("/api/login",async(req,res)=>{const email=String(req.body.email||"").trim().toLowerCase(),pw=String(req.body.password||""),u=read().users.find(x=>x.email===email);
 if(!u||!await bcrypt.compare(pw,u.passwordHash))return res.status(401).json({error:"Email or password is incorrect"});
 if(u.banned)return res.status(403).json({error:"This account is permanently banned until the owner unbans it.",banReason:u.banReason||"No reason provided"});res.json({token:token(u),user:safe(u)})});
app.get("/api/me",auth,(req,res)=>res.json({user:safe(req.user)}));
app.get("/api/owner/players",auth,owner,(_,res)=>res.json({players:read().users.map(safe)}));
app.post("/api/owner/ban",auth,owner,(req,res)=>{const db=read(),u=db.users.find(x=>x.id===req.body.userId),reason=String(req.body.reason||"").trim().slice(0,250);if(!u)return res.status(404).json({error:"Player not found"});if(u.role==="owner")return res.status(403).json({error:"Cannot ban owner"});if(reason.length<3)return res.status(400).json({error:"Enter a ban reason (at least 3 characters)"});u.banned=true;u.banReason=reason;u.bannedAt=new Date().toISOString();write(db);for(const client of io.sockets.sockets.values())if(client.user&&client.user.id===u.id){client.emit("accountBanned",{reason});setTimeout(()=>client.disconnect(true),250)}res.json({ok:true,banReason:reason})});
app.post("/api/owner/unban",auth,owner,(req,res)=>{const db=read(),u=db.users.find(x=>x.id===req.body.userId);if(!u)return res.status(404).json({error:"Player not found"});u.banned=false;u.banReason="";u.bannedAt=null;write(db);res.json({ok:true})});
const rooms=new Map(),summary=()=>[...rooms].map(([id,r])=>({id,count:r.players.size,capacity:r.capacity,mode:"team-fight"}));
io.use((s,next)=>{try{const d=jwt.verify(s.handshake.auth?.token,JWT_SECRET),u=read().users.find(x=>x.id===d.sub);if(!u||u.banned)return next(new Error(u?.banned?("Account banned: "+(u.banReason||"No reason provided")):"Account unavailable"));s.user=safe(u);next()}catch{next(new Error("Login required"))}});
function roomSnapshot(r){return [...r.players.values()].map(p=>({...p}))}
function publishRoom(id,r){io.to(id).emit("roomState",{roomId:id,capacity:r.capacity,players:roomSnapshot(r)})}
function join(s,id,reply){
 const r=rooms.get(id);if(!r)return reply({error:"Room not found"});
 if(r.players.size>=r.capacity)return reply({error:"Room is full"});
 if(s.roomId){const old=rooms.get(s.roomId);s.leave(s.roomId);if(old){old.players.delete(s.id);publishRoom(s.roomId,old)}}
 const counts=[0,0];for(const p of r.players.values())counts[p.team]++;
 const team=counts[0]<counts[1]?0:1;
 s.join(id);s.roomId=id;s.lastAttackAt=0;
 const p={id:s.id,userId:s.user.id,name:s.user.name,team,x:team===0?-2:2,z:(r.players.size%3)*2-2,hp:100,maxHp:100,alive:true};
 r.players.set(s.id,p);reply({ok:true,roomId:id,capacity:r.capacity,players:roomSnapshot(r)});
 publishRoom(id,r);io.emit("rooms",summary());
}
function finishRound(id,r,winner){
 if(r.roundOver)return;r.roundOver=true;io.to(id).emit("roundOver",{winner});
 setTimeout(()=>{if(!rooms.has(id))return;r.roundOver=false;for(const p of r.players.values()){p.hp=100;p.alive=true;p.x=p.team===0?-2:2;p.z=0}publishRoom(id,r)},4000);
}
io.on("connection",s=>{
 s.emit("rooms",summary());
 s.on("createRoom",({capacity}={},cb=()=>{})=>{
  const max=Math.max(2,Math.min(6,Number(capacity)||2));
  const id=crypto.randomBytes(3).toString("hex").toUpperCase();
  rooms.set(id,{capacity:max,players:new Map(),roundOver:false});
  join(s,id,cb);
 });
 s.on("joinRoom",({roomId}={},cb=()=>{})=>join(s,String(roomId||"").trim().toUpperCase(),cb));
 s.on("move",p=>{
  const r=rooms.get(s.roomId),old=r?.players.get(s.id);if(!r||!old||!p||!old.alive)return;
  old.x=Math.max(-45,Math.min(45,Number(p.x)||0));old.z=Math.max(-45,Math.min(45,Number(p.z)||0));
  s.to(s.roomId).emit("playerMoved",{id:s.id,x:old.x,z:old.z});
 });
 s.on("attack",({targetId}={})=>{
  const r=rooms.get(s.roomId),attacker=r?.players.get(s.id),target=r?.players.get(String(targetId||""));
  const now=Date.now();if(!r||r.roundOver||!attacker||!target||!attacker.alive||!target.alive||attacker.team===target.team||now-(s.lastAttackAt||0)<650)return;
  const distance=Math.hypot(attacker.x-target.x,attacker.z-target.z);if(distance>3.4)return;
  s.lastAttackAt=now;target.hp=Math.max(0,target.hp-25);
  io.to(s.roomId).emit("attackFx",{attackerId:s.id,targetId:target.id,damage:25,hp:target.hp});
  if(target.hp===0){target.alive=false;io.to(s.roomId).emit("playerKnockedOut",{playerId:target.id});}
  const alive=[0,1].map(team=>[...r.players.values()].filter(p=>p.team===team&&p.alive).length);
  if(alive[0]===0||alive[1]===0)finishRound(s.roomId,r,alive[0]===0?1:0);
  else publishRoom(s.roomId,r);
 });
 s.on("disconnect",()=>{
  const id=s.roomId,r=rooms.get(id);if(!r)return;
  r.players.delete(s.id);io.to(id).emit("playerLeft",s.id);
  if(!r.players.size)rooms.delete(id);else publishRoom(id,r);
  io.emit("rooms",summary());
 });
});
server.listen(PORT,"0.0.0.0",()=>console.log("REALITY SHIFT on port "+PORT));
