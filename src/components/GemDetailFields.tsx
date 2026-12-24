import { GEM_DETAIL_FIELDS, type GemDetails } from "@/lib/gemDetails";

/** Colour, origin, treatment and measurements for an item form. Free text, with suggestions while typing. */
export function GemDetailFields({ defaults, disabled, idPrefix = "gem" }: { defaults?: Partial<GemDetails>; disabled?: boolean; idPrefix?: string }) {
  return (
    <>
      {GEM_DETAIL_FIELDS.map((f) => {
        const id = `${idPrefix}-${f.key}`;
        return (
          <div key={f.key}>
            <label className="label" htmlFor={id}>
              {f.label}
            </label>
            <input
              id={id}
              className="input"
              name={f.key}
              maxLength={f.max}
              placeholder={f.placeholder}
              defaultValue={defaults?.[f.key] ?? ""}
              disabled={disabled}
              list={f.suggestions.length > 0 ? `${id}-list` : undefined}
              autoComplete="off"
            />
            {f.suggestions.length > 0 && (
              <datalist id={`${id}-list`}>
                {f.suggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            )}
          </div>
        );
      })}
    </>
  );
}
