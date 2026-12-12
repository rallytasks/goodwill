# Card receipt coding: getting started

## What Andy heard

Employees code every card purchase to an account, department and location by hand, even though most vendors repeat.

Is that right? If not, tell Andy's AI what's different, and start from your version.

Goal: Suggest the right account, department and location for every card purchase, and the employee just confirms.

Principle: Excel is the record. The browser does the website work.

## Your Excel sheet

An Excel sheet of last year's coded card transactions: vendor, item, account, department, location. That history is the lookup.

## Steps

1. **Build the lookup (week 1).** Export last year's coded transactions. Ask Claude to build a vendor-and-item lookup to account, department and location.
2. **Suggest codes (week 1).** New transactions get suggested codes from the lookup. The employee confirms or fixes each one.
3. **Let the browser do the upload (week 2).** The browser assistant downloads transactions from your card portal, fills the sheet and uploads the coded file and receipts.
4. **Learn from fixes (ongoing).** Every correction is added to the lookup, so suggestions improve.

## Two ways to run the browser steps

- **My browser assistant.** I've built a tool that runs on your computer, reads your Excel sheet and does the clicking and typing in the website for you. Nothing leaves your computer. Ask me and I'll set you up.
- **A browser extension.** Claude in Chrome, or Microsoft's own browser agent in Copilot if your license includes it, can do the same steps while you watch.

Either way, you check the work before anything is submitted.

## Measure

Corrections per upload. Minutes per employee each month. Days to close the card cycle.

Talk these through with your computer. You don't need to type it all.
