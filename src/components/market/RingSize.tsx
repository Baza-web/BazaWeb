import { FieldError } from "@/components/FieldForm";
import { RING_SIZES, RING_SIZE_UNSURE } from "@/lib/ringSizes";
import { HELP, LABEL, PROBLEM } from "./form";
import { FIELD } from "./look";

/** Which size a ring is made or sent in. Whoever doesn't know says so, and the shop asks. */
export function RingSize() {
  return (
    <div>
      <label className={LABEL} htmlFor="ringSize">Ring size</label>
      <select id="ringSize" name="ringSize" required defaultValue="" className={FIELD} aria-describedby="ringSize-help ringSize-problem">
        <option value="" disabled>Choose your size</option>
        {RING_SIZES.map(([size, mm]) => <option key={size} value={size}>US {size} · {mm} mm</option>)}
        <option value={RING_SIZE_UNSURE}>I&apos;m not sure: ask me first</option>
      </select>
      <p id="ringSize-help" className={HELP}>The millimetres are the inside width of a ring that fits you. Between two sizes, take the larger one.</p>
      <FieldError name="ringSize" className={PROBLEM} />
    </div>
  );
}
