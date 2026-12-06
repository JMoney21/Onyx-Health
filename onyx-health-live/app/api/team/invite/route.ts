import {createClient} from "@supabase/supabase-js";
import {NextResponse} from "next/server";

export async function POST(req:Request){
 const reply=(message:string,status:number)=>NextResponse.json({message},{status});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL || "https://yqwngdjjyoiczuotfbgl.supabase.co";
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 const origin=process.env.ONYX_APP_ORIGIN;
 if(!key||!origin)return reply("Provider invitations are not configured.",503);
 const token=req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return reply("Please sign in again.",401);
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user}}=await admin.auth.getUser(token);
 if(!user)return reply("Please sign in again.",401);
 const {data:actor}=await admin.from("profiles").select("role").eq("id",user.id).single();
 if(!["owner","admin"].includes(actor?.role))return reply("Only an owner or admin can invite providers.",403);
 const body=await req.json().catch(()=>null);
 const name=typeof body?.name==="string"?body.name.trim():"";
 const email=typeof body?.email==="string"?body.email.trim():"";
 if(!name||name.length>100||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email))return reply("Enter a valid name and email.",400);
 const {data,error}=await admin.auth.admin.inviteUserByEmail(email,{redirectTo:new URL("/login?recovery=1",origin).toString()});
 if(error||!data.user)return reply("Invite could not be sent. Check whether the email already has an account and verify email delivery settings.",400);
 const saved=await admin.from("profiles").upsert({id:data.user.id,full_name:name,role:"provider"});
 if(saved.error)return reply("The invite was sent, but the provider profile was not saved. Check the new account in Supabase before retrying.",500);
 return reply("Provider invited.",200);
}
