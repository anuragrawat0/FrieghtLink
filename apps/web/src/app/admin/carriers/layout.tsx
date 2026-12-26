import type { ReactNode } from "react";
import { CarrierReviews } from "../../../features/carriers/CarrierReviews";

export default function CarrierReviewsLayout({ children }: { children: ReactNode }) {
  return <>{children}<CarrierReviews /></>;
}
