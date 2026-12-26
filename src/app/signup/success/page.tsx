import { BAND_TEXT, GemBand, PublicFrame } from "@/components/market/PublicFrame";
import { ON_GEM } from "@/components/market/look";

export default function SignupSuccessPage() {
  return (
    <PublicFrame stone="emerald">
      <GemBand stone="emerald" title="Payment received">
        <p className={BAND_TEXT}>
          Your business is being set up now. This usually takes just a few seconds. Sign in with the email and password you just entered.
        </p>
        <a href="/login" className={`${ON_GEM} mt-6`}>Go to sign in</a>
      </GemBand>
    </PublicFrame>
  );
}
