import type { Metadata } from "next";
import AccountClient from "@/components/AccountClient";

export const metadata: Metadata = {
  title: "Account · Sealed Santa",
};

export default function AccountPage() {
  return <AccountClient />;
}
