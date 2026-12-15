import { DetailSkeleton } from "@/components/experiences/experience-skeletons";

export default function ExperienceLoading() {
  return (
    <div className="mx-auto w-full max-w-[1640px] px-4 py-6 pb-24 sm:px-6 lg:px-8">
      <DetailSkeleton />
    </div>
  );
}
