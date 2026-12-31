import Link from "next/link";

const PACKAGES_LIST_NOTE =
  "Rize Merkez'e 100 km dışında yapılacak hizmetlerde ekstra yol ve konaklama masrafları eklenir.";

const boxClass =
  "rounded-2xl border border-[#93f8b6]/20 bg-[#93f8b6]/[0.06] px-4 py-3 text-center text-sm leading-relaxed text-zinc-300";

export function PackagesBundleDiscountNote() {
  return (
    <div className="mx-auto mt-6 max-w-2xl space-y-3">
      <p className={boxClass}>
        Özel çekim planı ve ödeme seçenekleri için{" "}
        <Link
          href="/contact"
          className="font-medium text-[#93f8b6] underline-offset-4 hover:underline"
        >
          iletişime geçiniz.
        </Link>
      </p>
      <p className={boxClass}>
        <span className="font-medium text-[#93f8b6]">Not:</span>{" "}
        {PACKAGES_LIST_NOTE}
      </p>
    </div>
  );
}
