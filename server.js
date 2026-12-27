const express=require("express"),http=require("http"),path=require("path"),fs=require("fs"),crypto=require("crypto"),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken");
const {Server}=require("socket.io");
const app=express(),server=http.createServer(app),io=new Server(server);
const PORT=process.env.PORT||3000,JWT_SECRET=process.env.JWT_SECRET,OWNER_EMAIL=(process.env.OWNER_EMAIL||"uzair.mukabir@gmail.com").toLowerCase(),OWNER_SETUP_KEY=process.env.OWNER_SETUP_KEY;
if(!JWT_SECRET){console.error("Set JWT_SECRET before starting.");process.exit(1)}
const dir=path.join(__dirname,"data"),dbFile=path.join(dir,"users.json");fs.mkdirSync(dir,{recursive:true});if(!fs.existsSync(dbFile))fs.writeFileSync(dbFile,'{"users":[]}');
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
const rooms=new Map(),summary=()=>[...rooms].map(([id,r])=>({id,count:r.players.size,capacity:r.capacity}));
io.use((s,next)=>{try{const d=jwt.verify(s.handshake.auth?.token,JWT_SECRET),u=read().users.find(x=>x.id===d.sub);if(!u||u.banned)return next(new Error(u?.banned?("Account banned: "+(u.banReason||"No reason provided")):"Account unavailable"));s.user=safe(u);next()}catch{next(new Error("Login required"))}});
function join(s,id,reply){const r=rooms.get(id);if(!r)return reply({error:"Room not found"});if(r.players.size>=r.capacity)return reply({error:"Room full"});if(s.roomId)s.leave(s.roomId);s.join(id);s.roomId=id;const p={id:s.id,userId:s.user.id,name:s.user.name,x:0,z:0};r.players.set(s.id,p);reply({ok:true,roomId:id,players:[...r.players.values()]});s.to(id).emit("playerJoined",p);io.emit("rooms",summary())}
io.on("connection",s=>{s.emit("rooms",summary());s.on("createRoom",({capacity}={},cb=()=>{})=>{const id=crypto.randomBytes(3).toString("hex").toUpperCase();rooms.set(id,{capacity:Math.max(2,Math.min(50,Number(capacity)||8)),players:new Map()});join(s,id,cb)});s.on("joinRoom",({roomId}={},cb=()=>{})=>join(s,String(roomId||"").trim().toUpperCase(),cb));s.on("move",p=>{const r=rooms.get(s.roomId);if(!r||!p)return;const v={id:s.id,userId:s.user.id,name:s.user.name,x:Math.max(-100,Math.min(100,Number(p.x)||0)),z:Math.max(-100,Math.min(100,Number(p.z)||0))};r.players.set(s.id,v);s.to(s.roomId).emit("playerMoved",v)});s.on("disconnect",()=>{const r=rooms.get(s.roomId);if(!r)return;r.players.delete(s.id);s.to(s.roomId).emit("playerLeft",s.id);if(!r.players.size)rooms.delete(s.roomId);io.emit("rooms",summary())})});
server.listen(PORT,"0.0.0.0",()=>console.log("REALITY SHIFT on port "+PORT));
