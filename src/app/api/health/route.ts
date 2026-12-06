import { NextResponse } from "next/server";
import { prisma } from "@/backend/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Used by Render's health check: reports unhealthy if the database is unreachable.
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "error", database: "unreachable" }, { status: 503 });
  }
}
