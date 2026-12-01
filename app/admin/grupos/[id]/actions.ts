
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/utils/phone";

function isUUID(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

async function getAuthorizedGroup(groupId: string) {
  if (!isUUID(groupId)) {
    redirect("/admin/dashboard");
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin");
  }

  const { data: group, error } = await supabase
    .from("groups")
    .select("id, status")
    .eq("id", groupId)
    .eq("owner_id", user.id)
    .single();

  if (error || !group) {
    redirect("/admin/dashboard");
  }

  if (group.status !== "draft") {
    redirect(
      `/admin/grupos/${groupId}?error=group_locked`
    );
  }

  return supabase;
}

function validateParticipant(
  formData: FormData,
  groupId: string
) {
  const name = String(
    formData.get("name") ?? ""
  ).trim();

  const phone = normalizePhone(
    String(formData.get("phone") ?? "")
  );

  if (name.length < 2 || name.length > 100) {
    redirect(
      `/admin/grupos/${groupId}?error=invalid_name`
    );
  }

  if (!phone) {
    redirect(
      `/admin/grupos/${groupId}?error=invalid_phone`
    );
  }

  return { name, phone };
}

function handleDatabaseError(
  groupId: string,
  code: string
): never {
  console.error("Participant operation:", code);

  if (code === "23505") {
    redirect(
      `/admin/grupos/${groupId}?error=duplicate_phone`
    );
  }

  if (code === "23514") {
    redirect(
      `/admin/grupos/${groupId}?error=group_locked`
    );
  }

  redirect(
    `/admin/grupos/${groupId}?error=operation_failed`
  );
}

function refreshPages(groupId: string) {
  revalidatePath("/admin/dashboard");
  revalidatePath(`/admin/grupos/${groupId}`);
}

export async function addParticipant(
  formData: FormData
) {
  const groupId = String(
    formData.get("group_id") ?? ""
  );

  const supabase = await getAuthorizedGroup(groupId);

  const { name, phone } = validateParticipant(
    formData,
    groupId
  );

  const { error } = await supabase
    .from("participants")
    .insert({
      group_id: groupId,
      name,
      phone,
    });

  if (error) {
    handleDatabaseError(groupId, error.code);
  }

  refreshPages(groupId);

  redirect(
    `/admin/grupos/${groupId}?success=added`
  );
}

export async function updateParticipant(
  formData: FormData
) {
  const groupId = String(
    formData.get("group_id") ?? ""
  );

  const participantId = String(
    formData.get("participant_id") ?? ""
  );

  const supabase = await getAuthorizedGroup(groupId);

  if (!isUUID(participantId)) {
    redirect(
      `/admin/grupos/${groupId}?error=operation_failed`
    );
  }

  const { name, phone } = validateParticipant(
    formData,
    groupId
  );

  const { data, error } = await supabase
    .from("participants")
    .update({ name, phone })
    .eq("id", participantId)
    .eq("group_id", groupId)
    .select("id")
    .single();

  if (error || !data) {
    handleDatabaseError(
      groupId,
      error?.code ?? "NOT_FOUND"
    );
  }

  refreshPages(groupId);

  redirect(
    `/admin/grupos/${groupId}?success=updated`
  );
}

export async function deleteParticipant(
  formData: FormData
) {
  const groupId = String(
    formData.get("group_id") ?? ""
  );

  const participantId = String(
    formData.get("participant_id") ?? ""
  );

  const supabase = await getAuthorizedGroup(groupId);

  if (!isUUID(participantId)) {
    redirect(
      `/admin/grupos/${groupId}?error=operation_failed`
    );
  }

  const { data, error } = await supabase
    .from("participants")
    .delete()
    .eq("id", participantId)
    .eq("group_id", groupId)
    .select("id")
    .single();

  if (error || !data) {
    handleDatabaseError(
      groupId,
      error?.code ?? "NOT_FOUND"
    );
  }

  refreshPages(groupId);

  redirect(
    `/admin/grupos/${groupId}?success=deleted`
  );
}
