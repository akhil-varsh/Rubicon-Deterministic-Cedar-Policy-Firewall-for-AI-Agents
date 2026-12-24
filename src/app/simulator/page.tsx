import { SimulatorPage } from "@/components/rubicon/simulator";
import { AccountWorkspace } from "@/components/rubicon/workspace";

export const metadata = { title: "Crash-Test Simulator | Rubicon" };

export default function Page() {
  return <AccountWorkspace><SimulatorPage /></AccountWorkspace>;
}
