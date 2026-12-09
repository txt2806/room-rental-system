import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getAdminRoomById, getSiteSettings } from "@/lib/repository";

const LazyRoomForm = dynamic(
  () => import("@/components/admin/RoomForm").then((mod) => mod.RoomForm),
  {
    loading: () => <div className="h-96 animate-pulse rounded-[28px] bg-stone-200/70" />,
  },
);

export default async function EditRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const [room, settings] = await Promise.all([getAdminRoomById(id), getSiteSettings()]);
  if (!room) notFound();
  const hasCenter = settings.defaultLatitude !== 0 || settings.defaultLongitude !== 0;

  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-bold tracking-tight text-[#161B19] md:text-4xl">
        Chỉnh sửa phòng · {room.code}
      </h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[28px] bg-stone-200/70" />}>
        <LazyRoomForm
          room={room}
          defaultCenter={
            hasCenter
              ? { latitude: settings.defaultLatitude, longitude: settings.defaultLongitude }
              : undefined
          }
        />
      </Suspense>
    </>
  );
}
