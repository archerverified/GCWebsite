import { ContactQuickActions } from "./ContactQuickActions";

export function HeroSection() {
  return (
    <section
      className="relative w-full min-h-[400px] sm:min-h-[500px] lg:min-h-[660px] overflow-hidden border-2 border-gc-ink rounded-b-[8px]"
      data-font-probe="hero"
    >
      <img
        src="/images/homeimage.webp"
        alt=""
        width={1024}
        height={768}
        {...{ fetchpriority: "high" }}
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gc-ink/70" />
      <div className="relative container mx-auto px-4 sm:px-6 md:px-10 lg:px-16 xl:px-24 2xl:px-28 py-8 sm:py-12 lg:py-20">
        <div className="max-w-4xl mx-auto text-center">
          <h1 className="font-product-sans font-black text-2xl sm:text-3xl md:text-4xl lg:text-5xl leading-tight text-white mb-4 sm:mb-6 uppercase">
            <span className="text-gc-yellow">24/7 Garage Door Repair</span> in Dallas-Fort Worth
          </h1>
          <p className="font-product-sans font-bold text-lg sm:text-xl md:text-2xl text-white mb-6 sm:mb-8">
            Same-Day Repair & Garage Door Replacement Across DFW
          </p>

          <div className="mb-8 sm:mb-12">
            <ContactQuickActions />
          </div>
        </div>
      </div>
    </section>
  );
}
