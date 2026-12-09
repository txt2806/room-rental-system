import dynamic from "next/dynamic";
import { Suspense } from "react";
import { getSiteSettings } from "@/lib/repository";

const LazyRoomForm = dynamic(
  () => import("@/components/admin/RoomForm").then((mod) => mod.RoomForm),
  {
    loading: () => <div className="h-96 animate-pulse rounded-[28px] bg-stone-200/70" />,
  },
);

export default async function NewRoomPage() {
  const settings = await getSiteSettings();
  const hasCenter = settings.defaultLatitude !== 0 || settings.defaultLongitude !== 0;

  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-bold tracking-tight text-[#161B19] md:text-4xl">
        Thêm phòng mới
      </h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[28px] bg-stone-200/70" />}>
        <LazyRoomForm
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
