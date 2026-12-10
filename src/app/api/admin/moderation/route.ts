import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {createAdminClient} from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
async function requireAdmin(){
 const client=await createClient();const {data:{user},error}=await client.auth.getUser();if(error||!user)return null;
 const {data:profile,error:profileError}=await client.from("profiles").select("role").eq("id",user.id).maybeSingle();
 if(profileError||profile?.role!=="admin")return null;return user;
}
export async function GET(){
 const user=await requireAdmin();if(!user)return NextResponse.json({error:"Accès administrateur requis."},{status:403});
 const admin=createAdminClient();
 const [videos,comments,contentReports]=await Promise.all([
  admin.from("video_reports").select("id,video_id,reporter_id,reason,status,created_at").order("created_at",{ascending:false}).limit(100),
  admin.from("video_comment_reports").select("id,comment_id,reporter_id,reason,status,created_at").order("created_at",{ascending:false}).limit(100),
  admin.from("content_reports").select("id,target_type,target_id,live_id,reported_user_id,reporter_id,reason,details,status,created_at").order("created_at",{ascending:false}).limit(100)
 ]);
 if(videos.error||comments.error||contentReports.error){console.error("File modération:",videos.error||comments.error||contentReports.error);return NextResponse.json({error:"Impossible de charger la file de modération."},{status:500});}
 return NextResponse.json({videos:videos.data||[],comments:comments.data||[],contentReports:contentReports.data||[]},{headers:{"Cache-Control":"no-store"}});
}
export async function PATCH(request:Request){
 const user=await requireAdmin();if(!user)return NextResponse.json({error:"Accès administrateur requis."},{status:403});
 try{
  const body=await request.json();const type=body.type==="comment"?"comment":body.type==="content"?"content":"video";const id=String(body.id||"");const status=String(body.status||"");
  if(!id||!["reviewing","actioned","dismissed","resolved","rejected","pending"].includes(status))return NextResponse.json({error:"Mise à jour invalide."},{status:400});
  const admin=createAdminClient();const table=type==="content"?"content_reports":type==="comment"?"video_comment_reports":"video_reports";
  const updatePayload=type==="content"?{status,resolved_by:user.id}:{status};
  const {error}=await admin.from(table).update(updatePayload).eq("id",id);if(error)throw error;
  return NextResponse.json({success:true});
 }catch(error){console.error("Mise à jour modération:",error);return NextResponse.json({error:"Impossible de mettre à jour ce signalement."},{status:500});}
}
