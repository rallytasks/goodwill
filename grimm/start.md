# Card receipt coding: getting started

## What you wrote (summary of your Dec 9 write-up)

20 employees submit credit card uploads and receipts. Each employee enters each transaction on an Excel spreadsheet and sends it to the Accounting Manager. Employees struggle to enter the right account, department and location; a lot of time goes to corrections.
Ideal: AI recognizes vendors and items and suggests the account, department and location, using past purchases, as the employee enters it; the employee confirms.

## What Andy heard

Twenty employees list their card transactions in Excel and send them to you with receipts. They often pick the wrong account, department or location, and you spend a lot of time on corrections. You want the sheet to suggest the codes from past purchases as the employee types, and the employee confirms.

Is that right? If not, tell Andy's AI what's different, and start from your version.

## Goal

Fewer corrections for you. The employee confirms a suggestion and doesn't have to guess.

Use made-up examples with Andy's AI, never real participant, client or payroll records.

## Steps

1. **Gather (day 1).** Put the sheets you've already corrected into one Excel file. Those are your right answers.
2. **Build the lookup (day 1).** Ask Copilot for one row per vendor and item with the account, department and location used most often. Where history disagrees with itself, leave the code blank. Without Copilot, a pivot table and XLOOKUP do the same job.
3. **Add it to the employee sheet (week 1).** Typing a vendor shows the suggested codes. Dropdown lists hold only valid accounts, departments and locations.
4. **Pilot (weeks 2 to 4).** Three or four employees, one cycle.
5. **Learn from fixes (ongoing).** Each correction updates the lookup.
6. **Then automate (later).** Once the lookup is trusted, Power Automate can watch the inbox where card statements and receipts arrive, add the suggested codes to each employee's sheet, and email the employee to confirm. You review only what they change or leave blank.

## Questions for the coach to ask

Do all 20 use the same sheet layout? Which goes wrong most: account, department or location? Do department and location usually follow the employee? Which vendors need different accounts depending on what was bought? Where do the coded sheets go after you fix them? Do you keep your corrected versions?

## Measure

Corrections per sheet. Your minutes per sheet. Share of suggestions accepted.

Talk these through with your computer. You don't need to type it all.
