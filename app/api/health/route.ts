 
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("health_check");

    if (error || data !== "ok") {
      console.error("Supabase health check:", error);

      return NextResponse.json(
        {
          status: "error",
          database: "unavailable",
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      status: "ok",
      database: "connected",
      application: "Meu Amigo Secreto",
    });
  } catch (error) {
    console.error("Connection:", error);

    return NextResponse.json(
      {
        status: "error",
        database: "connection_failed",
      },
      { status: 503 }
    );
  }
}
