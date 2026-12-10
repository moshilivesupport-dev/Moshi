import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/supabase/admin";
import MediaMigrationPanel from "./MediaMigrationPanel";

export const dynamic = "force-dynamic";

export default async function AdminMediaMigrationPage() {
  const auth = await requireAdmin();
  if (!auth.ok) redirect(auth.status === 401 ? "/auth/login" : "/");
  return <MediaMigrationPanel />;
}
