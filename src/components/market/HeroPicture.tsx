/**
 * The marketplace's sign: a sapphire on an opened stone paper. The stones are
 * computer-made, so never use these files as a listing's photo. The picture is
 * lighter than the section's flat blue, so its edges fade into it.
 *
 * Wide screens: laid behind the words, as tall as the section, against its right
 * edge. Smaller screens: below the search, where the picture's own calm top is.
 */
export function HeroPicture() {
  return (
    <picture className="relative -mt-[18vw] block w-full sm:-mt-[4vw] xl:absolute xl:inset-y-0 xl:right-0 xl:mt-0 xl:w-auto">
      <source media="(max-width: 639px)" srcSet="/market/hero-phone.webp" width={1080} height={1350} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/market/hero-wide.webp"
        width={2400}
        height={1350}
        fetchPriority="high"
        alt="A blue sapphire resting on an opened stone paper, beside a card of five blues from pale to deep and two folded stone papers."
        className="h-auto w-full [mask-image:linear-gradient(transparent,#000_30%)] xl:h-full xl:w-auto xl:max-w-none xl:[mask-image:linear-gradient(90deg,transparent,#000_40%)]"
      />
    </picture>
  );
}
