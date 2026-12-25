// While a console page loads: the shape of what is coming (a heading, a strip of numbers, a panel), inside the frame.
import { PageBody, Skeleton } from "@maple/ui";

export default function Loading() {
  return (
    <div aria-busy="true">
      <div className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-2 sm:pr-6 sm:pl-3"><Skeleton className="h-9 w-48" /><Skeleton className="mt-2 h-5 w-72 max-w-full" /></div>
      <PageBody>
        <Skeleton className="h-[126px] w-full rounded-lg" />
        <Skeleton className="h-80 w-full rounded-lg" />
      </PageBody>
    </div>
  );
}
