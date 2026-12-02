import type { VerificationStatus } from "./types";
import { StatusBadge } from "../ui/presentation";

const labels: Record<VerificationStatus, string> = {
  DRAFT: "Draft", PENDING: "Pending review", APPROVED: "Approved", REJECTED: "Rejected",
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return <StatusBadge status={status} label={labels[status]} live />;
}
