import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="GET"&&req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const admin=createClient(url,serviceKey,{auth:{persistSession:false}});
 const {data,error}=await admin.from("app_control").select("is_shutdown,shutdown_message,broadcast_id,broadcast_message,broadcast_at").eq("id",true).single();
 if(error)return json({error:"App status unavailable"},503);
 return json({isShutdown:!!data.is_shutdown,shutdownMessage:data.shutdown_message,broadcastId:data.broadcast_id,broadcastMessage:data.broadcast_message,broadcastAt:data.broadcast_at});
});
