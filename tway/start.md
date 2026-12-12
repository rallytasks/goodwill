# Mobile Donation Center scheduling: getting started

## What Andy heard

One Mobile Donation Center booking means entering the same details in HubSpot, Outlook and the follow-up emails, and it's easy to double-book a trailer.

Is that right? If not, tell Andy's AI what's different, and start from your version.

Goal: One reservation, entered once, flows to HubSpot, Outlook and the follow-up emails.

Principle: Excel is the record. The browser does the website work.

## Your Excel sheet

An Excel sheet of reservations: donor, address, trailer, delivery date, pickup date, status. Trailer availability is just a filter on this sheet.

## Steps

1. **Make the sheet (day 1).** Ask Claude: "Turn my current Mobile Donation Center steps into an Excel sheet with one row per reservation."
2. **Check availability (day 1).** Ask Claude to add a column that flags when a trailer is already booked on those dates.
3. **Let the browser do the entry (week 1).** For each new row, the browser assistant creates the HubSpot deal, schedules the three emails and creates both calendar invites. You approve each one.
4. **Watch for surveys (week 2).** The assistant checks for new survey responses each morning and adds them to the sheet.

## Two ways to run the browser steps

- **My browser assistant.** I've built a tool that runs on your computer, reads your Excel sheet and does the clicking and typing in the website for you. Nothing leaves your computer. Ask me and I'll set you up.
- **A browser extension.** Claude in Chrome, or Microsoft's own browser agent in Copilot if your license includes it, can do the same steps while you watch.

Either way, you check the work before anything is submitted.

## Measure

Minutes per reservation. Missed emails or invites. Days to see survey feedback.

Talk these through with your computer. You don't need to type it all.
