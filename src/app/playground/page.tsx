import { PolicyStudio } from "@/components/rubicon/studios";
import { AccountWorkspace } from "@/components/rubicon/workspace";

export const metadata = { title: "Break It Yourself | Rubicon" };

export default function Page() {
  return <AccountWorkspace><PolicyStudio mode="playground" /></AccountWorkspace>;
}
