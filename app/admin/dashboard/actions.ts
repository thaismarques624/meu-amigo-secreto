
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createGroup(formData: FormData) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin");
  }

  const name = String(formData.get("name") ?? "").trim();

  if (name.length < 3 || name.length > 100) {
    redirect("/admin/dashboard?error=invalid_name");
  }

  const { error } = await supabase
    .from("groups")
    .insert({
      name,
      owner_id: user.id,
      status: "draft",
    });

  if (error) {
    console.error("Create group:", error.code);
    redirect("/admin/dashboard?error=create_failed");
  }

  revalidatePath("/admin/dashboard");

  redirect("/admin/dashboard?success=created");
}

export async function signOut() {
  const supabase = await createClient();

  const { error } = await supabase.auth.signOut();

  if (error) {
    redirect("/admin/dashboard?error=logout_failed");
  }

  redirect("/admin");
}
