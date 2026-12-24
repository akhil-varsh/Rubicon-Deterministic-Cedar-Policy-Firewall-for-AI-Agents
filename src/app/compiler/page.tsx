import { PolicyStudio } from "@/components/rubicon/studios";
import { AccountWorkspace } from "@/components/rubicon/workspace";

export const metadata = { title: "Policy Compiler | Rubicon" };

export default function Page() {
  return <AccountWorkspace><PolicyStudio mode="compiler" /></AccountWorkspace>;
}
