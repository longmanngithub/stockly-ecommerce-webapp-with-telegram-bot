import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Nothing Store — Direct Hardware",
  description:
    "Official direct e-commerce store for Nothing Phones, Audio, Watches, CMF, and Accessories.",
};

export default function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
