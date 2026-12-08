import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSuperadmin as checkIsSuperadmin } from "@/lib/superadmin";
import { listCustomerMembers, addCustomerMember, listCustomers } from "@/lib/db";

// GET /api/team?customer_id=xxx — Get team members for a customer tenant
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get("customer_id");

    // Fetch accessible customers for user
    const accessibleCustomers = await listCustomers(
      undefined,
      user.id,
      user.email ?? undefined,
    );

    const isSuperadmin = checkIsSuperadmin(user);

    let targetCustomerId = customerId;
    if (!targetCustomerId && accessibleCustomers.length > 0) {
      targetCustomerId = accessibleCustomers[0].id;
    }

    if (!targetCustomerId) {
      return NextResponse.json(
        { error: "Customer ID is required or no customer found" },
        { status: 400 },
      );
    }

    // Verify caller has access to this customer
    const hasAccess =
      isSuperadmin ||
      accessibleCustomers.some((c) => c.id === targetCustomerId);

    if (!hasAccess) {
      return NextResponse.json(
        { error: "Forbidden: You do not have access to this tenant" },
        { status: 403 },
      );
    }

    const members = await listCustomerMembers(targetCustomerId);
    return NextResponse.json({ data: members });
  } catch (error) {
    console.error("[api/team] GET Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch team members",
      },
      { status: 500 },
    );
  }
}

// POST /api/team — Invite a team member to a customer tenant
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { customer_id, email, role } = body;

    if (!customer_id || !email || !email.trim()) {
      return NextResponse.json(
        { error: "customer_id and valid email are required" },
        { status: 400 },
      );
    }

    const cleanEmail = email.toLowerCase().trim();
    const isSuperadmin = checkIsSuperadmin(user);

    // Verify caller has permission (must be superadmin or member with admin/owner role)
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

    const newMember = await addCustomerMember(
      customer_id,
      cleanEmail,
      role || "agent",
    );

    return NextResponse.json({ success: true, data: newMember });
  } catch (error) {
    console.error("[api/team] POST Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to invite team member",
      },
      { status: 400 },
    );
  }
}
