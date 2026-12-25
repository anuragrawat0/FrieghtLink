import type { VerificationStatus } from "./types";
import { StatusBadge } from "../ui/presentation";

const labels: Record<VerificationStatus, string> = {
  DRAFT: "Draft", PENDING: "Pending review", APPROVED: "Approved", REJECTED: "Rejected",
};

export function VerificationBadge({ status, large }: { status: VerificationStatus; large?: boolean }) {
  return <StatusBadge status={status} label={labels[status]} live large={large} />;
}
