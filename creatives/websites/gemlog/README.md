# GemLog OS website pictures

For https://gemlog.baza-boutique.com. Approved by the owner on 25 December 2026.

| File | Where it goes | Alt text |
| --- | --- | --- |
| `gemlog-wide-2400x1350.webp` | Top of the page, computer | A blue sapphire resting on an opened stone paper, beside a card of five blues from pale to deep and two folded stone papers. |
| `gemlog-phone-1080x1350.webp` | Top of the page, phone | Same as above |
| `gemlog-share-1200x630.jpg` | Share picture (`og:image`) | Same as above |

**Placing it:** the calm space is on the left, and at the top on the phone version. Use white text. The background is the site's blue (`#1C4FA3`) under a light, so it varies a little: let the picture fill the whole section instead of placing it as a box on flat blue.

**How it was made:** a 3D scene built and rendered for this page. No stock pictures and no paid tools.

**Please do not use it as a listing photo.** The stones are computer-made, not stones for sale. The lines on the folded papers are left empty on purpose, so no weight, origin, treatment or price is claimed.

## Screens of the system (`screens/`)

Real screens of GemLog OS, taken 25 December 2026 from a test copy with the new sign.
The business (Lotus Gems), every person, stone and price are made up. The only thing
hidden is the notice about turning on notifications.

| Computer, 1600 x 1000 | Phone, 780 x 1600 | Alt text |
| --- | --- | --- |
| `stock-list-computer.webp` | `stock-list-phone.webp` | The stock list: each stone with its number, branch, price and where it is, in stock, reserved or at the lab. |
| `sales-computer.webp` | `sale-invoice-phone.webp` | Computer: the list of sales, paid, part paid and unpaid. Phone: one sale with its total and what is still to pay. |
| `print-labels-computer.webp` | `print-labels-phone.webp` | Labels with a QR code, ready to print at their exact size. |

On the phone the sales list has to be pushed sideways, so its picture shows one sale instead.
The QR codes in these pictures lead to a test address that doesn't exist outside.

### One stone through the system (new inside look, 26 December 2026)

The front page follows one made-up stone, LG148, a blue sapphire. It was walked through the real
system on its own calendar, and each picture was taken at its own moment. Lotus Gems, Example
Cutting, Example Gem Lab, Example Buyer, every price and the number SAMPLE-0148 are made up.
The photo of the stone is computer-made.

| Computer, 1600 x 1000 | Phone, 780 x 1600 | Alt text |
| --- | --- | --- |
| `added-computer.webp` | `added-phone.webp` | The stone's own page: its photo, where it is now, its details and the first line of its record. |
| `cutter-computer.webp` | `cutter-phone.webp` | Recutting: the sapphire went out at 3.41 ct and came back at 3.12 ct, with the cutter's fee. |
| `lab-computer.webp` | `lab-phone.webp` | Lab trips: three stones at the lab, since when, and the day each is expected back. |
| `label-computer.webp` | `label-phone.webp` | Print labels: the sapphire's label with its QR code, name, weight and number. |
| `sold-computer.webp` | `sold-phone.webp` | Computer: the list of sales, each marked paid, partly paid or unpaid. Phone: the invoice for LG148, half paid, with the balance. |

All ten are in. Their invoice number, INV0219, is the short kind the owner chose on 26 December.

## Five more stones (`stones/`)

With the seven in `public/market/gem` there is one stone for each of the twelve hues in
`src/lib/gemField.ts`. Three files each, made like the first seven: `<stone>.webp` (1000 x 1000),
`<stone>-s.webp` (120 x 120) and `<stone>-turn.webp` (21 pictures of 640 x 640, one under the other).
Copy them into `public/market/gem`.

They are computer-made. Never use them as a listing's photo or call one a piece for sale.

Lines for `src/components/market/showpieces.ts`. The labels are samples, like the first seven:

```ts
{ key: "mandarin", name: "Mandarin garnet", word: "Mandarin", hue: "orange", label: { weight: "3.40 ct", cut: "Cushion", treatment: "Untreated", origin: "Namibia", report: "Yes" }, fact: "Mandarin garnet is spessartine. Manganese makes it orange." },
{ key: "rhodolite", name: "Rhodolite", hue: "magenta", label: { weight: "2.95 ct", cut: "Octagon", treatment: "Untreated", origin: "Tanzania", report: "None shown" }, fact: "Rhodolite is a garnet, between pyrope and almandine." },
{ key: "tanzanite", name: "Tanzanite", hue: "violet", label: { weight: "4.10 ct", cut: "Trillion", treatment: "Heated", origin: "Tanzania", report: "Yes" }, fact: "Tanzanite is zoisite, mined in one small part of Tanzania." },
{ key: "aquamarine", name: "Aquamarine", hue: "teal", label: { weight: "5.60 ct", cut: "Emerald cut", treatment: "Heated", origin: "Brazil", report: "Stated by seller" }, fact: "Aquamarine is beryl, like emerald. Iron makes it blue." },
{ key: "alexandrite", name: "Alexandrite", hue: "purple", label: { weight: "1.72 ct", cut: "Oval", treatment: "Untreated", origin: "Sri Lanka", report: "Yes" }, fact: "Alexandrite looks green by day and red by lamplight." },
```

### One stone a day

In this order, by the date in Colombo, so that a day never looks like the day before:
sapphire, mandarin, emerald, rhodolite, yellow, tanzanite, ruby, aquamarine, padparadscha,
alexandrite, tsavorite, spinel. Twelve days, so no stone stays with one weekday.
Show today's stone first and the next six in the strip.

The alexandrite changes colour as it turns, from green through purple to red. The others don't.
