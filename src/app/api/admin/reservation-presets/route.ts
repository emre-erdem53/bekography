import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { presetKeySchema, savePresetSchema } from "@/lib/reservation-presets";
import {
  deleteReservationPreset,
  getReservationPresets,
  saveReservationPreset,
} from "@/lib/reservation-presets-store";
import { formatZodError } from "@/lib/validation-errors";

export async function GET() {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;

  try {
    return NextResponse.json(await getReservationPresets());
  } catch (error) {
    console.error("GET /api/admin/reservation-presets", error);
    return NextResponse.json(
      { error: "Kayıtlı paket ayarları yüklenemedi" },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;

  try {
    const parsed = savePresetSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 },
      );
    }

    const { shootTypeId, section, data } = parsed.data;
    const shootType = await prisma.shootType.findUnique({
      where: { id: shootTypeId },
      select: { id: true },
    });
    if (!shootType) {
      return NextResponse.json({ error: "Paket bulunamadı" }, { status: 404 });
    }

    await saveReservationPreset(section, shootTypeId, data);
    return NextResponse.json({ data });
  } catch (error) {
    console.error("PUT /api/admin/reservation-presets", error);
    return NextResponse.json({ error: "Kaydedilemedi" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;

  try {
    const parsed = presetKeySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 },
      );
    }

    await deleteReservationPreset(parsed.data.section, parsed.data.shootTypeId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/admin/reservation-presets", error);
    return NextResponse.json({ error: "Kayıt silinemedi" }, { status: 500 });
  }
}
