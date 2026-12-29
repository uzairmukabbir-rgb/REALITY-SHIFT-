import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json = (body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const pair = (a:string,b:string)=>a < b ? [a,b] : [b,a];
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return json({error:"POST required"},405);
  const url=Deno.env.get("SUPABASE_URL")!, anon=Deno.env.get("SUPABASE_ANON_KEY")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader=req.headers.get("Authorization")||"";
  const userClient=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const {data:authData,error:authError}=await userClient.auth.getUser();
  if(authError||!authData.user) return json({error:"Please log in again"},401);
  const user=authData.user;
  const {data:profile,error:profileError}=await admin.from("profiles").select("id,banned").eq("id",user.id).single();
  if(profileError||!profile) return json({error:"Player profile unavailable"},403);
  if(profile.banned) return json({error:"Account is banned"},403);
  let body:Record<string,unknown>; try{body=await req.json()}catch{return json({error:"Invalid JSON"},400)}
  const action=String(body.action||"");
  const {data:globalControl,error:globalControlError}=await admin.from("app_control").select("is_shutdown,shutdown_message").eq("id",true).maybeSingle();
  if(globalControlError) return json({error:"Could not verify server status"},503);
  if(globalControl?.is_shutdown) return json({error:globalControl.shutdown_message||"Server has been shut down.",shutdown:true},503);

  const targetId=String(body.targetId||"");
  const targetIsActive=async(id:string)=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return false; const {data,error}=await admin.from("profiles").select("id,banned").eq("id",id).maybeSingle(); return !error && !!data && data.banned===false;};
  if(action==="searchPlayers"){
    const q=String(body.query||"").trim().replace(/[%_]/g,"").slice(0,24);
    if(q.length<2) return json({players:[]});
    const {data,error}=await admin.from("profiles").select("id,display_name").neq("id",user.id).ilike("display_name","%"+q+"%").limit(20);
    if(error) return json({error:"Player search failed"},500);
    return json({players:data||[]});
  }
  if(action==="friends"){
    const {data,error}=await admin.from("friendships").select("user_a,user_b,created_at").or("user_a.eq."+user.id+",user_b.eq."+user.id).order("created_at",{ascending:false});
    if(error) return json({error:"Could not load friends"},500);
    const ids=(data||[]).map((r:any)=>r.user_a===user.id?r.user_b:r.user_a);
    const {data:profiles,error:pe}=ids.length?await admin.from("profiles").select("id,display_name").in("id",ids):{data:[],error:null};
    if(pe) return json({error:"Could not load friend profiles"},500);
    return json({friends:(profiles||[]).map((p:any)=>({id:p.id,name:p.display_name}))});
  }
  if(action==="requests"){
    const {data,error}=await admin.from("friend_requests").select("id,sender_id,created_at").eq("receiver_id",user.id).eq("status","pending").order("created_at",{ascending:true});
    if(error) return json({error:"Could not load requests"},500);
    const ids=(data||[]).map((r:any)=>r.sender_id);
    const {data:profiles}=ids.length?await admin.from("profiles").select("id,display_name").in("id",ids):{data:[]};
    const names=new Map((profiles||[]).map((p:any)=>[p.id,p.display_name]));
    return json({requests:(data||[]).map((r:any)=>({id:r.id,senderId:r.sender_id,name:names.get(r.sender_id)||"Player"}))});
  }
  if(action==="sendRequest"){
    if(!targetId||targetId===user.id) return json({error:"Choose another player"},400);
    if(!await targetIsActive(targetId)) return json({error:"That player is unavailable"},404);
    const {data:existing}=await admin.from("friendships").select("user_a").eq("user_a",pair(user.id,targetId)[0]).eq("user_b",pair(user.id,targetId)[1]).maybeSingle();
    if(existing) return json({error:"Already friends"},409);
    const {data:reverse}=await admin.from("friend_requests").select("id").eq("sender_id",targetId).eq("receiver_id",user.id).eq("status","pending").maybeSingle();
    if(reverse){
      await admin.from("friend_requests").update({status:"accepted",responded_at:new Date().toISOString()}).eq("id",reverse.id);
      const [a,b]=pair(user.id,targetId); const {error}=await admin.from("friendships").upsert({user_a:a,user_b:b},{onConflict:"user_a,user_b"});
      if(error) return json({error:"Could not accept existing request"},500);
      return json({ok:true,accepted:true});
    }
    const {error}=await admin.from("friend_requests").insert({sender_id:user.id,receiver_id:targetId});
    if(error) return json({error:error.code==="23505"?"A request is already pending":"Could not send request"},error.code==="23505"?409:500);
    return json({ok:true});
  }
  if(action==="respondRequest"){
    const requestId=String(body.requestId||"");
    const accept=body.accept===true;
    const {data:request,error}=await admin.from("friend_requests").select("id,sender_id,receiver_id,status").eq("id",requestId).eq("receiver_id",user.id).eq("status","pending").maybeSingle();
    if(error||!request) return json({error:"Request not found"},404);
    const {error:updateError}=await admin.from("friend_requests").update({status:accept?"accepted":"declined",responded_at:new Date().toISOString()}).eq("id",requestId);
    if(updateError) return json({error:"Could not update request"},500);
    if(accept){const [a,b]=pair(user.id,request.sender_id);const {error:friendError}=await admin.from("friendships").upsert({user_a:a,user_b:b},{onConflict:"user_a,user_b"});if(friendError)return json({error:"Request accepted but friendship could not be saved"},500)}
    return json({ok:true});
  }
  if(action==="removeFriend"){
    if(!targetId||targetId===user.id) return json({error:"Invalid friend"},400);
    const [a,b]=pair(user.id,targetId);
    const {error}=await admin.from("friendships").delete().eq("user_a",a).eq("user_b",b);
    if(error) return json({error:"Could not remove friend"},500);
    return json({ok:true});
  }
  if(action==="sendInvite"){
    if(!targetId||targetId===user.id) return json({error:"Invalid friend"},400);
    if(!await targetIsActive(targetId)) return json({error:"That player is unavailable"},404);
    const [a,b]=pair(user.id,targetId);
    const {data:friend}=await admin.from("friendships").select("user_a").eq("user_a",a).eq("user_b",b).maybeSingle();
    if(!friend) return json({error:"You can invite friends only"},403);
    const roomId=String(body.roomId||"").trim().toUpperCase();
    if(!/^[A-Z0-9]{3,12}$/.test(roomId)) return json({error:"Enter a valid room code"},400);
    const {error}=await admin.from("game_invites").insert({sender_id:user.id,recipient_id:targetId,room_id:roomId});
    if(error) return json({error:"Could not send invite"},500);
    return json({ok:true});
  }
  if(action==="invites"){
    const {data,error}=await admin.from("game_invites").select("id,sender_id,room_id,created_at").eq("recipient_id",user.id).eq("status","pending").order("created_at",{ascending:true});
    if(error) return json({error:"Could not load invites"},500);
    const ids=(data||[]).map((r:any)=>r.sender_id);
    const {data:profiles}=ids.length?await admin.from("profiles").select("id,display_name").in("id",ids):{data:[]};
    const names=new Map((profiles||[]).map((p:any)=>[p.id,p.display_name]));
    return json({invites:(data||[]).map((r:any)=>({id:r.id,senderId:r.sender_id,roomId:r.room_id,name:names.get(r.sender_id)||"Player"}))});
  }
  if(action==="respondInvite"){
    const inviteId=String(body.inviteId||"");
    const accept=body.accept===true;
    const {data:invite,error}=await admin.from("game_invites").select("id,room_id").eq("id",inviteId).eq("recipient_id",user.id).eq("status","pending").maybeSingle();
    if(error||!invite) return json({error:"Invite not found"},404);
    const {error:updateError}=await admin.from("game_invites").update({status:accept?"accepted":"declined",responded_at:new Date().toISOString()}).eq("id",inviteId);
    if(updateError) return json({error:"Could not update invite"},500);
    return json({ok:true,roomId:accept?invite.room_id:null});
  }
  return json({error:"Unknown action"},400);
});
