import type { Fee } from "@/lib/clientMoney";
import { whatsappDigits } from "@/lib/clientMoneyMath";
import { reminder } from "./words";

/** Opens the owner's own WhatsApp or email with the words filled in. Nothing is sent from here. */
export function Remind({ fee, from }: { fee: Fee; from: string }) {
  const phone = whatsappDigits(fee.client.phone);
  const words = encodeURIComponent(reminder(fee, from));
  const link = "btn-secondary min-h-[44px]";
  if (!phone && !fee.client.email) return <p className="text-sm text-stone-600">To send a reminder, add their email, or their phone with the country code (like +94…), under Details.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {phone && (
        <a className={link} href={`https://wa.me/${phone}?text=${words}`} target="_blank" rel="noopener noreferrer">
          Remind on WhatsApp
        </a>
      )}
      {fee.client.email && (
        <a className={link} href={`mailto:${encodeURIComponent(fee.client.email)}?subject=${encodeURIComponent(`Payment for ${fee.what}`)}&body=${words}`}>
          Remind by email
        </a>
      )}
    </div>
  );
}
