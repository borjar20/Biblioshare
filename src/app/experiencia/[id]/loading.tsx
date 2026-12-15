import { SkeletonLine } from "@/components/ui/skeleton";

export default function ExperienceLoading() {
  return (
    <div className="mx-auto w-full max-w-[1640px] space-y-6 p-6">
      <SkeletonLine className="h-10 w-1/3" />
      <SkeletonLine className="h-96 w-full" />
    </div>
  );
}
