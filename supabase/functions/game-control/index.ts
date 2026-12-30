import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const OWNER_ACCOUNT_ID="ea61e942-81d6-48cc-a8fe-7a405489c937";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const authHeader=req.headers.get("Authorization")||"";
 const userClient=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
 const admin=createClient(url,serviceKey,{auth:{persistSession:false}});
 const {data:authData,error:authError}=await userClient.auth.getUser();
 if(authError||!authData.user)return json({error:"Please log in again"},401);
 const user=authData.user;
 const {data:profile,error:profileError}=await admin.from("profiles").select("id,display_name,role,banned,ban_reason").eq("id",user.id).single();
 if(profileError||!profile)return json({error:"Player profile unavailable"},403);
 if(profile.banned)return json({error:"Account banned",banReason:profile.ban_reason},403);
 let body:Record<string,unknown>;try{body=await req.json()}catch{return json({error:"Invalid JSON"},400)}
 const action=String(body.action||"");
 const ownerControlActions=["ownerOverview","ownerPlayers","adminPlayers","ban","unban","promoteOwner","revokeOwner","deleteAccount","setShutdown","sendBroadcast","endBroadcast","promoteAdmin","demoteAdmin","setAdminPermissions"];
 const {data:globalControl,error:globalControlError}=await admin.from("app_control").select("is_shutdown,shutdown_message").eq("id",true).maybeSingle();
 if(globalControlError)return json({error:"Could not verify server status"},503);
 if(globalControl?.is_shutdown&&!ownerControlActions.includes(action))return json({error:globalControl.shutdown_message||"Server has been shut down.",shutdown:true},503);

 if(action==="leaveRoom"){
  const roomId=String(body.roomId||"");
  if(roomId)await admin.from("room_members").delete().eq("room_id",roomId).eq("user_id",user.id);
  if(roomId){const {data:left}=await admin.from("room_members").select("user_id").eq("room_id",roomId).limit(1);if(!left?.length)await admin.from("game_rooms").delete().eq("id",roomId)}
  return json({ok:true});
 }
 if(action==="createRoom"||action==="joinRoom"){
  let roomId="",capacity=2;
  if(action==="createRoom"){
   capacity=Math.max(2,Math.min(6,Number(body.capacity)||2));roomId=crypto.randomUUID().replaceAll("-","").slice(0,6).toUpperCase();
   const {error}=await admin.from("game_rooms").insert({id:roomId,capacity,created_by:user.id});if(error)return json({error:"Could not create room"},500);
  }else{
   roomId=String(body.roomId||"").trim().toUpperCase();
   const {data:room,error}=await admin.from("game_rooms").select("id,capacity").eq("id",roomId).maybeSingle();
   if(error||!room)return json({error:"Room not found"},404);capacity=room.capacity;
  }
  await admin.from("room_members").delete().eq("user_id",user.id).neq("room_id",roomId);
  const {data:members,error:membersError}=await admin.from("room_members").select("user_id,team").eq("room_id",roomId);
  if(membersError)return json({error:"Could not load room"},500);
  if(!members.some((m:any)=>m.user_id===user.id)){
   if(members.length>=capacity)return json({error:"Room is full"},409);
   const team0=members.filter((m:any)=>m.team===0).length;
   const team=team0<Math.floor(capacity/2)?0:1;
   const {error}=await admin.from("room_members").insert({room_id:roomId,user_id:user.id,team});
   if(error)return json({error:"Could not join room"},500);
  }
  const {data:finalMembers,error:fmError}=await admin.from("room_members").select("user_id,team").eq("room_id",roomId);
  if(fmError)return json({error:"Could not load players"},500);
  const ids=finalMembers.map((m:any)=>m.user_id);
  const {data:profiles,error:profilesError}=await admin.from("profiles").select("id,display_name").in("id",ids);
  if(profilesError)return json({error:"Could not load player names"},500);
  const byId=new Map((profiles||[]).map((p:any)=>[p.id,p.display_name]));
  const players=finalMembers.map((m:any)=>{const teamMembers=finalMembers.filter((member:any)=>member.team===m.team);const slot=teamMembers.findIndex((member:any)=>member.user_id===m.user_id);return {id:m.user_id,userId:m.user_id,name:byId.get(m.user_id)||"Player",team:m.team,x:m.team===0?-34+slot*3:34-slot*3,z:m.team===0?-30:30,hp:100,maxHp:100,alive:true}});
  return json({ok:true,roomId,capacity,players,userId:user.id});
 }
 if(action==="ownerOverview"){
  if(profile.role!=="owner"||user.id!==OWNER_ACCOUNT_ID)return json({error:"Only the primary Owner account can view server information"},403);
  const [profilesResult,roomsResult,membersResult]=await Promise.all([
   admin.from("profiles").select("id,display_name,role,banned"),
   admin.from("game_rooms").select("id,capacity"),
   admin.from("room_members").select("room_id,user_id,team")
  ]);
  if(profilesResult.error||roomsResult.error||membersResult.error)return json({error:"Could not load server overview"},500);
  const profiles=profilesResult.data||[],rooms=roomsResult.data||[],members=membersResult.data||[];
  const names=new Map(profiles.map((p:any)=>[p.id,p.display_name||"Player"]));
  const roomCards=rooms.map((room:any)=>({id:room.id,capacity:room.capacity,members:members.filter((m:any)=>m.room_id===room.id).map((m:any)=>({name:names.get(m.user_id)||"Player",team:m.team}))}));
  return json({ok:true,backend:"online",generatedAt:new Date().toISOString(),stats:{accounts:profiles.length,banned:profiles.filter((p:any)=>p.banned).length,owners:profiles.filter((p:any)=>p.role==="owner").length,admins:profiles.filter((p:any)=>p.role==="admin").length,rooms:rooms.length,roomMemberships:members.length},rooms:roomCards});
 }
 if(action==="ownerOverview"||action==="ownerPlayers"||action==="adminPlayers"||action==="ban"||action==="unban"||action==="promoteOwner"||action==="revokeOwner"||action==="deleteAccount"||action==="setShutdown"||action==="sendBroadcast"||action==="endBroadcast"||action==="promoteAdmin"||action==="demoteAdmin"||action==="setAdminPermissions"){
  const isPrimaryOwner=profile.role==="owner"&&user.id===OWNER_ACCOUNT_ID;
  const permissionForAction:Record<string,string>={adminPlayers:"viewPlayers",ban:"banPlayers",unban:"unbanPlayers",deleteAccount:"deleteAccounts",sendBroadcast:"broadcast",endBroadcast:"broadcast",setShutdown:"shutdownApp"};
  if(action==="setAdminPermissions"&&!isPrimaryOwner)return json({error:"Only the Primary Owner can change Admin permissions"},403);
  if(!isPrimaryOwner){const needed=permissionForAction[action];if(profile.role!=="admin"||!needed||(profile.admin_permissions as Record<string,unknown>|null)?.[needed]!==true)return json({error:"Your Admin account does not have permission for this action"},403);}
  if(action==="setShutdown"){
   const enabled=body.enabled===true;
   const message=String(body.message||"Server has been shut down.").trim().slice(0,180)||"Server has been shut down.";
   const {error}=await admin.from("app_control").update({is_shutdown:enabled,shutdown_message:message,updated_at:new Date().toISOString()}).eq("id",true);
   if(error)return json({error:"Could not update app status"},500);
   return json({ok:true,isShutdown:enabled,message});
  }
  if(action==="endBroadcast"){
   const {error}=await admin.from("app_control").update({broadcast_id:null,broadcast_message:null,broadcast_at:null,updated_at:new Date().toISOString()}).eq("id",true);
   if(error)return json({error:"Could not end broadcast"},500);
   return json({ok:true,ended:true});
  }
  if(action==="sendBroadcast"){
   const message=String(body.message||"").trim().slice(0,300);
   if(!message)return json({error:"Write a broadcast message first"},400);
   const {error}=await admin.from("app_control").update({broadcast_id:crypto.randomUUID(),broadcast_message:message,broadcast_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",true);
   if(error)return json({error:"Could not send broadcast"},500);
   return json({ok:true,message});
  }
  if(action==="setAdminPermissions"){
   const targetId=String(body.userId||"");
   const {data:target,error:targetError}=await admin.from("profiles").select("id,role").eq("id",targetId).maybeSingle();
   if(targetError||!target||target.role!=="admin"||targetId===OWNER_ACCOUNT_ID)return json({error:"Choose an Admin account"},400);
   const supplied=(body.permissions&&typeof body.permissions==="object"?body.permissions:{}) as Record<string,unknown>;
   const permissions={viewPlayers:supplied.viewPlayers===true,banPlayers:supplied.banPlayers===true,unbanPlayers:supplied.unbanPlayers===true,deleteAccounts:supplied.deleteAccounts===true,broadcast:supplied.broadcast===true,shutdownApp:supplied.shutdownApp===true};
   const {error}=await admin.from("profiles").update({admin_permissions:permissions}).eq("id",targetId);
   if(error)return json({error:"Could not save Admin permissions"},500);
   return json({ok:true,permissions});
  }
  if(action==="adminPlayers"){
   const {data,error}=await admin.from("profiles").select("id,display_name,role,banned,ban_reason").eq("role","player").order("created_at");
   if(error)return json({error:"Could not load players"},500);
   return json({players:data.map((p:any)=>({id:p.id,name:p.display_name,role:p.role,banned:p.banned,banReason:p.ban_reason,admin_permissions:p.admin_permissions||{}}))});
  }
  if(action==="ownerPlayers"){
   const {data,error}=await admin.from("profiles").select("id,display_name,role,banned,ban_reason,created_at,admin_permissions").order("created_at");
   if(error)return json({error:"Could not load players"},500);
   return json({players:data.map((p:any)=>({id:p.id,name:p.display_name,role:p.role,banned:p.banned,banReason:p.ban_reason}))});
  }
  const targetId=String(body.userId||"");if(!targetId)return json({error:"Player ID required"},400);
  if(action==="deleteAccount"){
   if(targetId===OWNER_ACCOUNT_ID)return json({error:"The Primary Owner account is protected"},403);
   if(profile.role==="admin"){const {data:targetRole}=await admin.from("profiles").select("role").eq("id",targetId).maybeSingle();if(targetRole?.role!=="player")return json({error:"Admins can only delete normal Player accounts"},403);}
   const {data:authTarget,error:authTargetError}=await admin.auth.admin.getUserById(targetId);
   const targetEmail=authTarget?.user?.email;
   if(authTargetError||!targetEmail)return json({error:"Account not found"},404);
   const hmacKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(serviceKey),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
   const signed=await crypto.subtle.sign("HMAC",hmacKey,new TextEncoder().encode(targetEmail.trim().toLowerCase()));
   const fingerprint=Array.from(new Uint8Array(signed)).map((v)=>v.toString(16).padStart(2,"0")).join("");
   const {error:tombstoneError}=await admin.from("deleted_accounts").upsert({email_fingerprint:fingerprint},{onConflict:"email_fingerprint"});
   if(tombstoneError)return json({error:"Could not prepare the account deletion"},500);
   const cleanup=[
    await admin.from("room_members").delete().eq("user_id",targetId),
    await admin.from("friend_requests").delete().or("sender_id.eq."+targetId+",receiver_id.eq."+targetId),
    await admin.from("friendships").delete().or("user_a.eq."+targetId+",user_b.eq."+targetId),
    await admin.from("game_invites").delete().or("sender_id.eq."+targetId+",recipient_id.eq."+targetId),
    await admin.from("game_rooms").delete().eq("created_by",targetId),
    await admin.from("users").delete().eq("email",targetEmail)
   ];
   const failedCleanup=cleanup.find((item:any)=>item.error);
   if(failedCleanup){await admin.from("deleted_accounts").delete().eq("email_fingerprint",fingerprint);return json({error:"Could not remove all linked game data. The account was not deleted."},500)}
   const {error:deleteError}=await admin.auth.admin.deleteUser(targetId);
   if(deleteError){await admin.from("deleted_accounts").delete().eq("email_fingerprint",fingerprint);return json({error:"The login account could not be deleted. Please try again."},500)}
   await admin.from("profiles").delete().eq("id",targetId);
   const channel=admin.channel("account-control:"+targetId);
   await new Promise<void>((resolve)=>{const timeout=setTimeout(()=>resolve(),1200);channel.subscribe(async(status)=>{if(status==="SUBSCRIBED"){clearTimeout(timeout);try{await channel.send({type:"broadcast",event:"deleted",payload:{}})}finally{resolve()}}else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"){clearTimeout(timeout);resolve()}})});
   await admin.removeChannel(channel);
   return json({ok:true,deleted:true});
  }
  if(action==="promoteAdmin"||action==="demoteAdmin"){
   if(targetId===OWNER_ACCOUNT_ID)return json({error:"The Primary Owner account is protected"},403);
   const {data:target,error:targetError}=await admin.from("profiles").select("id,role").eq("id",targetId).maybeSingle();
   if(targetError||!target)return json({error:"Player not found"},404);
   if(target.role==="owner")return json({error:"Remove Owner permissions first before changing this account's Admin role"},403);
   const nextRole=action==="promoteAdmin"?"admin":"player";
   if(action==="demoteAdmin"&&target.role!=="admin")return json({error:"This account is not an Admin"},400);
   if(action==="promoteAdmin"&&target.role==="admin")return json({ok:true,role:"admin"});
   const {error}=await admin.from("profiles").update({role:nextRole,admin_permissions:{}}).eq("id",targetId);
   if(error)return json({error:action==="promoteAdmin"?"Could not grant Admin permissions":"Could not remove Admin permissions"},500);
   return json({ok:true,role:nextRole});
  }
  if(action==="promoteOwner"||action==="revokeOwner"){
   const {data:target,error:targetError}=await admin.from("profiles").select("id,role").eq("id",targetId).maybeSingle();
   if(targetError||!target||targetId===OWNER_ACCOUNT_ID)return json({error:"Player not found or protected"},404);
   if(action==="promoteOwner"){
    if(target.role==="owner")return json({ok:true,role:"owner"});
    const {error}=await admin.from("profiles").update({role:"owner"}).eq("id",targetId);
    if(error)return json({error:"Could not grant Owner permissions"},500);
    return json({ok:true,role:"owner"});
   }
   if(target.role!=="owner")return json({ok:true,role:target.role});
   const {error}=await admin.from("profiles").update({role:"admin"}).eq("id",targetId);
   if(error)return json({error:"Could not remove Owner permissions"},500);
   return json({ok:true,role:"admin"});
  }
  if(action==="ban"){
   const reason=String(body.reason||"").trim().slice(0,250);if(reason.length<3)return json({error:"Enter a ban reason (at least 3 characters)"},400);
   const {data:target}=await admin.from("profiles").select("role").eq("id",targetId).maybeSingle();
   if(profile.role==="admin"&&target?.role!=="player")return json({error:"Admins can only moderate normal Player accounts"},403);
   if(!target||target.role==="owner"||targetId===OWNER_ACCOUNT_ID)return json({error:"Player not found or protected"},404);
   const {error}=await admin.from("profiles").update({banned:true,ban_reason:reason}).eq("id",targetId);
   if(error)return json({error:"Ban failed"},500);
   await admin.from("room_members").delete().eq("user_id",targetId);
   const channel=admin.channel("account-control:"+targetId);
   await new Promise<void>((resolve)=>{const timeout=setTimeout(()=>resolve(),1800);channel.subscribe(async(status)=>{if(status==="SUBSCRIBED"){clearTimeout(timeout);try{await channel.send({type:"broadcast",event:"banned",payload:{reason}})}finally{resolve()}}else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"){clearTimeout(timeout);resolve()}})});
   await admin.removeChannel(channel);
   return json({ok:true,banReason:reason});
  }
  if(action==="unban"&&profile.role==="admin"){const {data:target}=await admin.from("profiles").select("role").eq("id",targetId).maybeSingle();if(target?.role!=="player")return json({error:"Admins can only moderate normal Player accounts"},403);}
  const {error}=await admin.from("profiles").update({banned:false,ban_reason:""}).eq("id",targetId);
  if(error)return json({error:"Unban failed"},500);return json({ok:true});
 }
 return json({error:"Unknown action"},400);
});