import Image from "next/image";

export default function MeasureLogo({ width }: { width: number }) {
  // Both wordmarks share a 1440 × 288 viewBox.
  const size = { width, height: width / 5 };

  return (
    <>
      <Image
        src="/images/measure_logo_horizontal_black.svg"
        alt="生数 Measure"
        {...size}
        className="h-auto dark:hidden"
      />
      <Image
        src="/images/measure_logo_horizontal_white.svg"
        alt="生数 Measure"
        {...size}
        className="hidden h-auto dark:block"
      />
    </>
  );
}
