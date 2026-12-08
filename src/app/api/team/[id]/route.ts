import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSuperadmin as checkIsSuperadmin } from "@/lib/superadmin";
import { updateCustomerMember, removeCustomerMember, listCustomers } from "@/lib/db";

// PATCH /api/team/[id] — Update team member (e.g. edit email or role)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { customer_id, user_email, role } = body;

    if (!customer_id) {
      return NextResponse.json(
        { error: "customer_id is required" },
        { status: 400 },
      );
    }

    const isSuperadmin = checkIsSuperadmin(user);
    const accessibleCustomers = await listCustomers(
      undefined,
      user.id,
      user.email ?? undefined,
    );

    const targetCustomer = accessibleCustomers.find(
      (c) => c.id === customer_id,
    );

    if (!isSuperadmin && !targetCustomer) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission on this business" },
        { status: 403 },
      );
    }

    await updateCustomerMember(id, customer_id, {
      user_email,
      role,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[api/team/[id]] PATCH Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update team member",
      },
      { status: 500 },
    );
  }
}

// DELETE /api/team/[id] — Remove team member from business
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const customer_id = searchParams.get("customer_id");

    if (!customer_id) {
      return NextResponse.json(
        { error: "customer_id is required in query params" },
        { status: 400 },
      );
    }

    if (id.startsWith("owner_")) {
      return NextResponse.json(
        { error: "Tidak dapat menghapus pemilik utama bisnis" },
        { status: 400 },
      );
    }

    const isSuperadmin = checkIsSuperadmin(user);
    const accessibleCustomers = await listCustomers(
      undefined,
      user.id,
      user.email ?? undefined,
    );

    const targetCustomer = accessibleCustomers.find(
      (c) => c.id === customer_id,
    );

    if (!isSuperadmin && !targetCustomer) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission on this business" },
        { status: 403 },
      );
    }

    await removeCustomerMember(id, customer_id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[api/team/[id]] DELETE Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to remove team member",
      },
      { status: 500 },
    );
  }
}
