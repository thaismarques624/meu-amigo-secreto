 "use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import {
  runSmsOrchestrator,
} from "@/lib/sms/orchestrator";

function isUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

// ==================================================
// AUTOMATIC DRAW AND SMS PROCESSING
// ==================================================

export async function performDraw(
  formData: FormData
): Promise<void> {
  const groupId = String(
    formData.get("group_id") ?? ""
  ).toLowerCase();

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

  // Execute the secure draw transaction.

  const { data, error } = await supabase.rpc(
    "perform_draw",
    {
      p_group_id: groupId,
    }
  );

  if (error) {
    console.error("Draw operation failed", {
      code: error.code,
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

    if (
      ["40P01", "40001", "55P03"].includes(
        error.code
      )
    ) {
      redirect(
        `${groupPath}?error=draw_conflict`
      );
    }

    redirect(`${groupPath}?error=draw_failed`);
  }

  // Validate the draw response.

  if (
    !data ||
    data.success !== true ||
    data.group_id !== groupId ||
    data.status !== "drawn"
  ) {
    redirect(`${groupPath}?error=draw_failed`);
  }

  // The draw has already been committed.
  // SMS failures must not invalidate the draw.

  let successCode = "draw_completed";

  try {
    const result =
      await runSmsOrchestrator(groupId);

    if (
      result.status === "interrupted"
    ) {
      successCode = "draw_sms_interrupted";

    } else if (
      result.status === "partial"
    ) {
      successCode = "draw_sms_partial";

    } else {
      successCode = "draw_sms_processed";
    }

  } catch {
    successCode = "draw_sms_interrupted";

    console.error(
      "Automatic SMS processing interrupted"
    );
  }

  revalidatePath("/admin/dashboard");
  revalidatePath(groupPath);

  redirect(
    `${groupPath}?success=${successCode}`
  );
}

// ==================================================
// RESUME PENDING SMS
// ==================================================

export async function resumeSmsProcessing(
  formData: FormData
): Promise<void> {
  const groupId = String(
    formData.get("group_id") ?? ""
  ).toLowerCase();

  if (!isUUID(groupId)) {
    redirect("/admin/dashboard?error=invalid_group");
  }

  const groupPath = `/admin/grupos/${groupId}`;

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin");
  }

  // Validate group ownership.

  const { data: group, error: groupError } =
    await supabase
      .from("groups")
      .select("id, status")
      .eq("id", groupId)
      .eq("owner_id", user.id)
      .single();

  if (groupError || !group) {
    redirect("/admin/dashboard?error=access_denied");
  }

  if (group.status !== "drawn") {
    redirect(
      `${groupPath}?error=sms_group_not_ready`
    );
  }

  let successCode = "sms_processed";
  let errorCode: string | null = null;

  try {
    const result =
      await runSmsOrchestrator(groupId);

    switch (result.status) {
      case "completed":
        successCode = "sms_processed";
        break;

      case "no_pending":
        successCode = "sms_no_pending";
        break;

      case "partial":
        successCode = "sms_partial";
        break;

      case "interrupted":
        errorCode = "sms_interrupted";
        break;
    }

  } catch {
    errorCode = "sms_interrupted";

    console.error(
      "SMS resume operation interrupted"
    );
  }

  revalidatePath("/admin/dashboard");
  revalidatePath(groupPath);

  if (errorCode) {
    redirect(
      `${groupPath}?error=${errorCode}`
    );
  }

  redirect(
    `${groupPath}?success=${successCode}`
  );
}