/** The details of a client, for a new one and an existing one. */
export function ClientFields({ client, lockedName, prefix }: { client?: { name: string; contactName: string | null; email: string | null; phone: string | null; notes: string | null }; lockedName?: string; prefix: string }) {
  return (
    <>
      {lockedName ? (
        <input type="hidden" name="name" value={lockedName} />
      ) : (
        <div>
          <label className="label" htmlFor={`${prefix}-name`}>
            Business name
          </label>
          <input className="input" id={`${prefix}-name`} name="name" required maxLength={120} defaultValue={client?.name} autoComplete="off" />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor={`${prefix}-contact`}>
            Contact person
          </label>
          <input className="input" id={`${prefix}-contact`} name="contactName" maxLength={120} defaultValue={client?.contactName ?? ""} autoComplete="off" />
        </div>
        <div>
          <label className="label" htmlFor={`${prefix}-email`}>
            Email
          </label>
          <input className="input" id={`${prefix}-email`} name="email" type="email" maxLength={190} defaultValue={client?.email ?? ""} autoComplete="off" />
        </div>
        <div>
          <label className="label" htmlFor={`${prefix}-phone`}>
            Phone
          </label>
          <input className="input" id={`${prefix}-phone`} name="phone" type="tel" maxLength={40} defaultValue={client?.phone ?? ""} autoComplete="off" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-notes`}>
          Notes (only you see them)
        </label>
        <textarea className="input" id={`${prefix}-notes`} name="notes" rows={2} maxLength={2000} defaultValue={client?.notes ?? ""} />
      </div>
    </>
  );
}
