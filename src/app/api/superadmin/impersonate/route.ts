import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSuperadmin } from "@/lib/superadmin";
import { getCustomer } from "@/lib/db";

// POST /api/superadmin/impersonate — Switch or clear impersonated customer tenant context
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !isSuperadmin(user)) {
      return NextResponse.json(
        { error: "Forbidden: Superadmin access required" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { customer_id } = body;

    const response = NextResponse.json({
      success: true,
      impersonated_customer_id: customer_id || null,
    });

    if (customer_id && customer_id.trim()) {
      const targetCustomer = await getCustomer(customer_id.trim());
      if (!targetCustomer) {
        return NextResponse.json(
          { error: "Customer not found" },
          { status: 404 },
        );
      }

      response.cookies.set("chatin_impersonate_tenant", customer_id.trim(), {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        maxAge: 60 * 60 * 24, // 24 hours
      });
    } else {
      response.cookies.set("chatin_impersonate_tenant", "", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        maxAge: 0,
      });
    }

    return response;
  } catch (error) {
    console.error("[api/superadmin/impersonate] Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to switch impersonation context",
      },
      { status: 500 },
    );
  }
}
