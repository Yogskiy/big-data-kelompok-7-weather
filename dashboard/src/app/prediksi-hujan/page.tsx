import type { Metadata } from "next";
import { PrediksiClient } from "@/components/prediction/prediksi-client";

export const metadata: Metadata = {
  title: "Prediksi hujan",
};

export default function PrediksiHujanPage() {
  return <PrediksiClient />;
}
