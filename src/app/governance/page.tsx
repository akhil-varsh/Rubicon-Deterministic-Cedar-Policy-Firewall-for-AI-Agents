import { GovernancePage } from "@/components/rubicon/studios";
import { AccountWorkspace } from "@/components/rubicon/workspace";

export const metadata = { title: "Governance & FinOps | Rubicon" };

export default function Page() {
  return <AccountWorkspace><GovernancePage /></AccountWorkspace>;
}
