"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function isUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

export async function performDraw(
  formData: FormData
): Promise<void> {
  const groupId = String(
    formData.get("group_id") ?? ""
  );

  // Validate group identifier.

  if (!isUUID(groupId)) {
    redirect("/admin/dashboard?error=invalid_group");
  }

  const groupPath = `/admin/grupos/${groupId}`;

  const supabase = await createClient();

  // Validate authenticated user.

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin");
  }

  // Require explicit confirmation.

  if (formData.get("confirm_draw") !== "yes") {
    redirect(`${groupPath}?error=draw_not_confirmed`);
  }

  // Execute the secure database function.

  const { data, error } = await supabase.rpc(
    "perform_draw",
    {
      p_group_id: groupId,
    }
  );

  // Handle database errors.

  if (error) {
    console.error("Draw operation failed", {
      code: error.code,
      message: error.message,
    });

    if (error.code === "42501") {
      redirect("/admin/dashboard?error=access_denied");
    }

    switch (error.message) {
      case "insufficient_participants":
        redirect(
          `${groupPath}?error=insufficient_participants`
        );

      case "group_already_drawn":
      case "draw_already_exists":
        redirect(
          `${groupPath}?error=group_already_drawn`
        );

      case "draw_generation_failed":
        redirect(
          `${groupPath}?error=draw_generation_failed`
        );
    }

    // Handle concurrency conflicts.

    if (
      ["40P01", "40001", "55P03"].includes(error.code)
    ) {
      redirect(
        `${groupPath}?error=draw_conflict`
      );
    }

    redirect(
      `${groupPath}?error=draw_failed`
    );
  }

  // Validate the RPC response.

  if (
    !data ||
    data.success !== true ||
    data.group_id !== groupId ||
    data.status !== "drawn"
  ) {
    redirect(
      `${groupPath}?error=draw_failed`
    );
  }

  // Refresh application data.

  revalidatePath("/admin/dashboard");
  revalidatePath(groupPath);

  // Redirect without exposing draw results.

  redirect(`${groupPath}?success=draw_completed`);
}