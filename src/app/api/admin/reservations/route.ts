import { NextResponse } from "next/server";
import { ReservationStatus } from "@prisma/client";
import { nanoid } from "nanoid";
import { calculateCancellationFeeMax, getEarliestShootDateInput } from "@/lib/cancellation-fee";
import { parseDateOnlyInput } from "@/lib/date-only";
import { requireAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {
  addReservationStatusHistory,
  buildProposedScheduleItemsFromReservationItems,
  evaluateReservationScheduleConflicts,
  getTrackingUrl,
} from "@/lib/reservations";
import { reservationNameFieldsFromInput } from "@/lib/reservation-utils";
import { getTodayKey } from "@/lib/reservation-list-filters";
import { formatZodError } from "@/lib/validation-errors";
import { createReservationSchema } from "@/lib/validations";
import {
  loadProductSnapshotsForItems,
  mapReservationItemCreatesForNewReservation,
} from "@/lib/reservation-item-snapshots";
import { remapRecordByItemKeys } from "@/lib/item-workflow-stage-tags";
import {
  buildYearOptions,
  getCurrentReservationYear,
  parseReservationYearParam,
} from "@/lib/reservation-year";

const reservationListInclude = {
  items: {
    include: {
      shootType: { include: { package: { include: { serviceArea: true } } } },
    },
    orderBy: { shootDate: "asc" as const },
  },
  installments: { orderBy: { sortOrder: "asc" as const } },
  request: true,
};

type ReservationYearRow = {
  id: string;
  year: number;
  status: ReservationStatus;
  deletedAt: Date | null;
};

async function loadReservationYearRows(): Promise<ReservationYearRow[]> {
  return prisma.$queryRaw<ReservationYearRow[]>`
    SELECT
      r.id,
      COALESCE(
        EXTRACT(YEAR FROM MIN(ri."shootDate"))::int,
        EXTRACT(YEAR FROM r."createdAt")::int
      ) AS year,
      r.status,
      r."deletedAt"
    FROM "Reservation" r
    LEFT JOIN "ReservationItem" ri ON ri."reservationId" = r.id
    GROUP BY r.id, r.status, r."deletedAt", r."createdAt"
  `;
}

async function loadReservationIdsForYear(year: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT r.id
    FROM "Reservation" r
    LEFT JOIN "ReservationItem" ri ON ri."reservationId" = r.id
    GROUP BY r.id, r."createdAt"
    HAVING COALESCE(
      EXTRACT(YEAR FROM MIN(ri."shootDate"))::int,
      EXTRACT(YEAR FROM r."createdAt")::int
    ) = ${year}
  `;
  return rows.map((row) => row.id);
}

export async function GET(request: Request) {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;

  try {
    const { searchParams } = new URL(request.url);

    // Ana liste: bugünden itibaren çekimi olanlar (tüm yıllar) ve taslaklar.
    if (searchParams.get("scope") === "upcoming") {
      const reservations = await prisma.reservation.findMany({
        where: {
          deletedAt: null,
          status: { not: "iptal" },
          OR: [
            { status: "taslak" },
            {
              items: {
                some: {
                  shootDate: { gte: new Date(`${getTodayKey()}T00:00:00Z`) },
                },
              },
            },
          ],
        },
        orderBy: { createdAt: "desc" },
        include: reservationListInclude,
      });
      return NextResponse.json({ reservations });
    }

    const currentYear = getCurrentReservationYear();
    // Yıl verilmezse tüm yıllar.
    const selectedYear = parseReservationYearParam(searchParams.get("year"));
    const showDeleted = searchParams.get("view") === "silinenler";

    const yearRows = await loadReservationYearRows();
    const rowsForView = yearRows.filter((row) =>
      showDeleted ? row.deletedAt !== null : row.deletedAt === null,
    );
    const yearOptions = buildYearOptions(rowsForView, currentYear);
    const reservationIds = selectedYear
      ? await loadReservationIdsForYear(selectedYear)
      : null;

    const reservations = reservationIds?.length !== 0
      ? await prisma.reservation.findMany({
          where: {
            ...(reservationIds ? { id: { in: reservationIds } } : {}),
            deletedAt: showDeleted ? { not: null } : null,
          },
          orderBy: showDeleted
            ? { deletedAt: "desc" }
            : { createdAt: "desc" },
          include: reservationListInclude,
        })
      : [];

    return NextResponse.json({
      reservations,
      yearOptions,
      selectedYear,
      view: showDeleted ? "silinenler" : "active",
    });
  } catch (error) {
    console.error("GET /api/admin/reservations", error);
    return NextResponse.json(
      { error: "Rezervasyonlar yüklenemedi" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;

  try {
    const body = await request.json();
    const parsed = createReservationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const proposed = await buildProposedScheduleItemsFromReservationItems(
      data.items,
    );
    const evaluation = await evaluateReservationScheduleConflicts(proposed);

    if (evaluation.timeOverlaps.length > 0) {
      return NextResponse.json(
        {
          error:
            "Aynı güne ikinci randevu yalnızca farklı saatlerde oluşturulabilir. Seçilen saatler mevcut randevuyla çakışıyor veya saat aralığı eksik.",
          code: "TIME_CONFLICT",
          conflicts: evaluation.timeOverlaps,
        },
        { status: 409 },
      );
    }

    if (evaluation.sameDayOnly.length > 0 && !data.allowDateConflicts) {
      return NextResponse.json(
        {
          error:
            "Seçilen tarihlerden biri veya birkaçı için zaten rezervasyon bulunmaktadır. Onaylarsanız aynı güne (farklı saatlerde) ikinci randevu eklenebilir.",
          code: "DATE_CONFLICT",
          conflicts: evaluation.sameDayOnly,
        },
        { status: 409 },
      );
    }

    const productSnapshots = await loadProductSnapshotsForItems(data.items);
    const itemsWithIds = data.items.map((item) => ({ ...item, id: nanoid(24) }));
    const nameFields = reservationNameFieldsFromInput(data);
    const cancellationFeeMax = calculateCancellationFeeMax(
      data.totalPrice,
      getEarliestShootDateInput(data.items.map((item) => item.shootDate)),
    );

    const reservation = await prisma.reservation.create({
      data: {
        trackingSlug: nanoid(12),
        requestId: data.requestId ?? null,
        ...nameFields,
        brideTc: data.brideTc ?? "",
        bridePhone: data.bridePhone,
        groomTc: data.groomTc ?? "",
        groomPhone: data.groomPhone,
        totalPrice: data.totalPrice,
        cancellationFeeMax,
        discountAmount: data.discountAmount,
        discountEnabled: data.discountEnabled ?? false,
        postShoot: data.postShoot,
        notes: data.notes ?? null,
        items: {
          create: mapReservationItemCreatesForNewReservation(
            itemsWithIds,
            productSnapshots,
          ),
        },
        installments: {
          create: data.installments.map((installment, index) => ({
            amount: installment.amount,
            dueDate: parseDateOnlyInput(installment.dueDate),
            paidAt: installment.paidAt ? new Date(installment.paidAt) : null,
            sortOrder: index,
          })),
        },
        statusHistory: {
          create: { status: "planlandi" },
        },
      },
      include: {
        items: {
          include: {
            shootType: { include: { package: { include: { serviceArea: true } } } },
          },
        },
        installments: { orderBy: { sortOrder: "asc" } },
      },
    });

    const keyToId = new Map(
      itemsWithIds.map((item, index) => [
        item.itemKey ?? `${item.shootTypeId}:${index}`,
        item.id,
      ]),
    );
    const remappedTags = remapRecordByItemKeys(
      data.postShoot.itemStageTags,
      keyToId,
    );

    if (remappedTags) {
      await prisma.reservation.update({
        where: { id: reservation.id },
        data: {
          postShoot: {
            ...data.postShoot,
            itemStageTags: remappedTags,
          },
        },
      });
    }

    return NextResponse.json({
      ...reservation,
      postShoot: remappedTags
        ? { ...data.postShoot, itemStageTags: remappedTags }
        : reservation.postShoot,
      trackingUrl: getTrackingUrl(reservation.trackingSlug),
    });
  } catch (error) {
    console.error("POST /api/admin/reservations", error);
    return NextResponse.json(
      { error: "Rezervasyon oluşturulamadı" },
      { status: 500 },
    );
  }
}
