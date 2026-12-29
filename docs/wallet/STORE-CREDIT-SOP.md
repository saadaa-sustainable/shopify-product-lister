# Store credit: master SOP

For everyone who gives or takes back store credit in the Product Lister (page **Wallet**).
Version 2, 28 Dec 2026. Screen names and messages are quoted exactly as the Lister shows them.

The page is called **Store credit** on screen and **Wallet** in the side menu. The Store credit and Store credit lead roles are live since 28 Dec 2026.

---

## Quick card (one page)

**Store credit is real money owed to a customer. Treat every entry like a bank transfer.**

Before you press the yellow button, check five things:

1. **Right customer**: name, phone and email on the right-hand panel match the ticket or order.
2. **Right amount**: in rupees, within your limit.
3. **Right type**: "Refund to wallet" only when the customer is getting their own money back for an order. Anything else is not a refund.
4. **Reason the customer can read**: it shows on their passbook. No internal names, no blame.
5. **Not already given**: open the customer's passbook and look for the same amount today.

| You are | One credit or deduct | Sheets | Add people |
|---|---|---|---|
| Store credit | up to ₹500 | no | no |
| Store credit lead | up to ₹2,000 | yes, each row up to ₹2,000 | yes, Store credit role only |
| Admin | up to ₹50,000 | yes | yes |

If it says **"Not confirmed yet. Do not add it again. We keep checking with Shopify."**: stop. Do not enter it again. Press **Send again** once on the yellow band, or wait: the Lister checks by itself.

Never: add the same credit twice, split one amount into smaller ones to get under a limit, give credit to yourself or family, share your sign-in, promise a customer an amount above your limit.

Stuck: ask a store credit lead → an admin → the Lister's technical owner. Always send the line code (WL-123) or sheet code (IMP-0012).

---

## 1. What store credit is

Store credit is a balance kept on the customer's Shopify account. The customer spends it at checkout on saadaa.in. The Lister's **Wallet** page is the only place we add or take back credit, so that every rupee has a line in the ledger with who did it, why and when.

Two uses:

| Use | What it is | Type to pick | Order number | Default expiry |
|---|---|---|---|---|
| **Settle an issue** | A gesture for a bad experience: late delivery, wrong item, a defect, a poor call. It is our money. | Goodwill or Compensation | Optional. Add it when the issue is about an order. | 90 days |
| **Refund as credit** | The customer's own money for a returned or cancelled order, given as credit instead of to the bank. | Refund to wallet | **Required** | Never expires |

Other add types: **Promotion** (a campaign or offer, 30 days) and **Other** (anything that fits none of the above; write a clear reason; never expires unless you pick a date).

A credit does not have to be tied to an order. Only **Refund to wallet**, **Refund reversal** and **Chargeback** need an order number.

## 2. Who may issue and limits

- Your limit shows next to the page title ("Up to ₹500 a credit").
- Limits are per entry and are enforced by the Lister. Above your limit you see: *"Above your limit of ₹500. Ask a store credit lead or an admin to give it."* Ask them to make the entry. Do not split it.
- A lead may add or remove people with the **Store credit** role only (**Team** tab). Only an admin can make someone a lead.
- The Store credit and Store credit lead roles open this page only. Nothing else in the Lister.
- Nobody gives credit to their own customer account or to a relative's. Ask another person to make the entry.
- Your sign-in is yours. The ledger records your email on every line.

## 3. Give credit to one customer

1. Open the Lister → **Wallet**. You land on **Give credit**.
2. Under **Who is the credit for?** type the phone number, email, name or Shopify customer ID. Wait for "Searching Shopify…" to finish and pick the right person. Phone or email is safest: names repeat.
3. Check the band at the top: name, email, phone, number of orders and the balance ("Same in Shopify"). Wrong person: **Change customer**.
4. Fill the **Credit slip**:
   - **What for**: keep **Give credit**.
   - **Type**: see section 1.
   - **Order number**: digits with or without `#`, like `#1601204`. Optional unless the label says "needed for …". A ticket number does not go here: use **Add a team note**.
   - **Amount**: rupees, for example `500` or `500.50`. The round buttons fill common amounts.
   - **Reason · shown on the passbook**: 3 to 300 characters, written for the customer. Good: "Late delivery". Bad: "courier messed up". The buttons under the box fill common reasons.
   - **Expires**: leave the default unless you were told otherwise.
   - **Add a team note**: staff only. Ticket number, who approved, anything the next person needs.
5. Read the bar at the bottom: "Give ₹200 to Name · Balance ₹220 → ₹420 · expires …". Press **Review**.
6. Read every row under **Check before it goes to Shopify**, then press **Give ₹X**. A popup asks "Give ₹X to Name?". Read the name and amount once more, then **Yes, give ₹X**.
7. Wait for the green **In Shopify** stamp and "Name has ₹X". Note the ledger line (WL-…) in the ticket.
8. Press **Copy customer message** and paste it to the customer in the ticket or chat. The Lister does not email the customer.

If a yellow note says the same order, or today, already has a credit for this customer: stop and look at the passbook below the slip. Only if it is truly a separate credit, tick **I checked. This is a separate credit.**

## 4. Take credit back from one customer

Use this only to correct a mistake or reverse a refund. Same steps, with **What for** on **Take back**.

- Types: **Correction** (a wrong entry), **Refund reversal** (order number required), **Chargeback** (order number required), **Other**.
- You cannot take back more than the balance: *"Name has ₹X. Deduct up to that."*
- If the customer has already spent the credit, there is nothing to take back. Stop and tell a lead or an admin.
- From a line in **History** you can press **Add a correction**: it opens the slip on Take back for that customer.

## 5. Many customers at once: the sheet

Only leads and admins see the **Sheet** tab.

1. **Sheet** tab → **Download blank sheet**.
2. Fill one row per customer. Keep the first row as it is:

   | Column | What to put |
   |---|---|
   | `phone_or_email` | 10-digit mobile, email, or Shopify customer ID. In Excel, format this column as Text so IDs do not turn into `8.2E+12`. |
   | `amount` | Rupees, above 0. Within your limit per row. |
   | `type` | `add` or `deduct`. Blank means add. |
   | `reason` | Shown on the customer's passbook. |
   | `order` | Order number. Optional. |
   | `expires_on` | `YYYY-MM-DD`, adds only. **Blank means never.** The sheet does not apply the 90-day default, so fill this in for goodwill and compensation. |

3. Save as **CSV** and drop it on the page. Nothing moves yet.
4. Read the summary: how many customers, total in, total out, **Ready**, **To fix**. Open "Rows to fix" and correct the file if needed, then upload again.
5. Check five rows against your source list by hand.
6. Press the yellow run button (**Credit N customers** or **Run N lines**), read the popup, then **Yes, credit them** or **Yes, run it**.
7. Small sheets (up to 300 rows): keep the page open until it says it is finished. Larger sheets run on Shopify's side and you can close the page.
8. When it finishes, open **See in ledger** and note the sheet code (IMP-…). Past runs are listed under **Sheets that ran**.

Sheet rules:

- A sheet with a row to add and an order number is recorded as "Refund to wallet"; without an order number, as "Goodwill".
- The same customer and amount twice in one sheet is flagged "Same as row N" and left out.
- If you see *"A sheet named F already ran as CODE. Running this one too moves the money again."*, stop. The Run button is off for a reason. Open the earlier run under **Sheets that ran** and check before doing anything else.
- One sheet runs at a time.
- Have a second person look at any sheet above 50 rows before it runs.

## 6. Expiry

- The date is the last day the customer can use the credit (end of day, India time). Shopify removes what is left after that and the ledger gets an "Expired" line.
- Refund credit is the customer's own money: leave it on **Never**.
- Expired credit cannot be brought back. If a customer deserves it again, add a new credit with a reason that says so.
- **Customers** tab → **Expiring in 30 days** lists who is about to lose credit.

## 7. How the customer uses it

- The credit sits on the Shopify customer account with the phone or email you picked. The customer must sign in to saadaa.in with that same phone or email.
- At checkout, store credit shows as a payment option and is applied to the order total. Any remainder is paid the usual way.
- Each credit keeps its own expiry date.
- Message to send (edit the amount and date): "We have added ₹500 store credit to your SAADAA account. Sign in on saadaa.in with this number and it will show at checkout. Valid till 28 March 2027."
- **Open point:** whether store credit shows in every checkout path on the site is being confirmed. Until then, if a customer says they cannot see it, check their passbook balance first, then raise it (section 11).

## 8. Correcting a mistake

Lines are never edited or deleted. A mistake is fixed with a new line.

| Mistake | What to do |
|---|---|
| Wrong amount, too much | Deduct the difference. Type **Correction**. Reason: "Correction of WL-123". |
| Wrong amount, too little | Add the difference with the same type and reason. |
| Wrong customer | Deduct the full amount from the wrong customer (Correction), then add it to the right one. If the wrong customer already spent it, stop and tell an admin. |
| Added twice | Deduct one of them (Correction). |
| Wrong type, reason or expiry | These cannot be changed. If it matters (for example a refund given a 90-day expiry), deduct it and add it again correctly, and say why in the team note. |
| Sheet ran with wrong rows | Do not upload it again. Make a correction sheet with `deduct` rows for the wrong ones and get a second person to check it. |

Tell a lead or an admin about any correction above ₹500 the same day.

## 9. Messages and what to do

### While filling the form

| Message | Meaning | Do this |
|---|---|---|
| Type an amount above ₹0 / Amount must look like 500 or 500.50 | Amount is empty or mistyped | Enter rupees only |
| Above your limit of ₹X. Ask … to give it. | Over your limit | Ask a lead or an admin to make the entry. Do not split it. |
| One line can move at most ₹50,000 | Over the system limit | Check the amount; it is almost always a typo |
| Name has ₹X. Deduct up to that. | Take back is more than the balance | Take back ₹X or less |
| Tick the box above to go on | This customer already has a credit for this order, or today | Check the passbook. Tick the box only if this is a separate credit. |
| Add a reason | Reason is missing or under 3 letters | Write the reason |
| Refund to wallet needs the order number | Type needs an order | Enter the order number |
| Order should look like #1601204 | Not an order number | Digits only; ticket numbers go in the team note |
| Pick an expiry after today | Date is today or past | Pick a later date |
| No Shopify customer matches "…" | Not found | Try the phone number or email. Do not create a customer to give credit. |

### After you confirm

| Message | Meaning | Do this |
|---|---|---|
| In Shopify | Done | Note the ledger line |
| Not given / Not taken · No money moved | Shopify refused it | Read the reason, fix it, press **Try again** or raise it |
| This was already recorded. Nothing new was sent. | You pressed twice; only one went | Nothing. Check the passbook shows one line. |
| Not confirmed yet. Do not add it again. We keep checking with Shopify. | Shopify did not answer in time. The credit may or may not be there. | **Do not enter it again.** Press **Send again** once. It checks Shopify first, so it cannot double. If it stays, raise it. |
| Shopify refused it: … | Shopify said no. Nothing moved. | Read the reason. Fix and make a new entry, or raise it with the line code. |
| This customer has no store credit to deduct | Balance is 0 | Nothing to take back |
| Balance is now lower than the deduct | The customer spent some meanwhile | Make a new, smaller deduct, or raise it |
| Unauthorized | You are signed out | Sign in again. **Check the passbook before retrying.** |
| Forbidden | Your account cannot do this | Ask a lead or an admin |
| Could not load: … / HTTP 504 / Failed to fetch | Network or a slow server | Press **Try again**. If you had just confirmed an entry, check the passbook first. |
| Any long technical text (`wallet_lines …`, `GraphQL …`) | A system error | Copy the text, check the passbook, raise it. Do not retry more than once. |

### Sheets

| Message | Do this |
|---|---|
| The sheet is empty / has no rows under the header | Check the file |
| Missing column(s): … | Use the blank sheet from the page; save as CSV, not Excel |
| More cells than the header: put amounts or text with a comma in quotes | A comma inside an amount or reason. Remove it or put the cell in quotes. |
| Not a phone, email or Shopify customer ID | Fix that cell; format the column as Text |
| Type must be add or deduct | Fix that cell |
| Only adds can have an expiry | Clear `expires_on` on deduct rows |
| Same as row N | A repeat. Delete one. |
| No customer with this phone or email | Shown after the run starts. That row is left out. Check the contact and handle the customer singly. |
| More than one customer has this phone or email: use the Shopify customer ID | Put the customer ID in that row |
| A sheet named F already ran as CODE… | Stop. See section 5. |
| CODE is still running… | Wait, or open it under Sheets that ran and press Stop |
| N not confirmed yet, do not add again | Leave it. The Lister keeps checking. Raise it if still there the next day. |
| Waiting for Shopify: bulk writes/reads are off… | A setting on Shopify's side. Nothing is lost. Raise it. |
| Stopped while starting the … step / Shopify cannot find the … job | **Do not upload again.** Raise it with the sheet code. |
| This sheet failed | Open the run, note what moved, raise it with the sheet code |

### Team tab

| Message | Do this |
|---|---|
| Type the full email address. | Enter the work email |
| That address is already on the team | Nothing to do |
| That address already belongs to a member with the … role. An admin can change it in the User Panel. | Ask an admin |
| That person is deactivated. An admin can reactivate them in the User Panel. | Ask an admin |
| You can only add / remove people with the Store credit role | Ask an admin for anything else |
| You cannot remove yourself | Ask another lead or an admin |

## 10. Never do this

- Never enter a credit again because the screen was slow. Check the passbook first.
- Never split an amount to fit your limit.
- Never give credit to yourself, a colleague or a relative.
- Never use "Refund to wallet" for a gesture, or "Goodwill" for a refund. Refund credit never expires and is reported differently.
- Never write internal names, blame or anything you would not say to the customer in the reason.
- Never put a customer's bank or card details anywhere on this page.
- Never add or take back store credit in the Shopify admin directly. It bypasses the limits and the reason.
- Never create a new Shopify customer just to give credit.
- Never upload a sheet again after an error without checking **Sheets that ran**.
- Never share a sign-in or use someone else's.
- Never promise an amount above your limit before a lead or an admin has agreed.

## 11. When to raise it, and to whom

| Situation | Raise to | Send |
|---|---|---|
| Amount above your limit | Store credit lead, then admin | Customer, amount, reason, ticket |
| "Not confirmed yet" still showing after one **Send again** | Admin | Line code WL-… |
| Credit given to the wrong customer and already spent | Admin, same day | Both customers, line code |
| Customer cannot see or use the credit at checkout | Admin | Customer contact, passbook balance, a screenshot from the customer |
| Any long technical error, or a sheet that failed or stopped | The Lister's technical owner | Line or sheet code, the exact text, the time |
| You think credit was misused | Admin, privately | What you saw, line codes |

## 12. Daily and weekly checks (leads and admins)

- Daily: **Give credit** start page. "Not confirmed" under **Team today** should be 0. If **Needs a retry** shows a line, press **Send again** once.
- Daily: **History** tab. The fourth figure should read "Ledger and Shopify agree". Scan today for repeats (same customer and amount) and for reasons that say nothing. The **Not confirmed** and **Refused** filters show what needs a look.
- Weekly: **Customers** → **Expiring in 30 days**, and **Team**: remove anyone who no longer needs access.

## 13. Screenshots

Screenshots of each step are taken on a test customer, never on a real one, once the new screens are live.
