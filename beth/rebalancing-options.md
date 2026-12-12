# Store rebalancing: options and tradeoffs

Goal: move raw donations from doors that get too much to stores that run short, early enough that the production shift has product.

Path: **Manual today → Human in the loop tomorrow → Fully automated with the OMS**

## Options

| | Microsoft automation | AI automation | Hybrid (recommended) |
|---|---|---|---|
| How it works | Power Automate reads a SharePoint list of stock and needs each morning, applies fixed rules, and emails a transfer list | Copilot reads the decision log you and Fitz keep, plus stock and needs, and drafts the day's transfers with reasons | Power Automate gathers the numbers and runs the clear-cut rules. Copilot drafts the judgment calls. You or Fitz approve in Teams |
| Cost | Likely $0 with your Microsoft 365 | About $30 per user per month for Copilot | About $30 per user per month, only for the people who approve |
| Strength | Simple, cheap, predictable | Learns your judgment, explains each move | Rules for the easy 80%, AI for the rest, a person signs off |
| Weakness | Rules miss judgment calls | Needs a good decision log; costs more | Two tools to set up |
| Who decides | The rules | The AI, if you let it | You or Fitz, every day |

## The three stages

1. **Manual today.** Store teams estimate needs and call Transportation. Late deliveries cost production hours.
2. **Human in the loop tomorrow.** Each morning a draft transfer plan lands in Teams. You or Fitz approve, edit or reject each move. Every decision goes into the log, so the drafts get better.
3. **Fully automated with the OMS.** The OMS already tracks trucks, stops and scans. Approved patterns run on their own; only exceptions reach a person.

## Measure

On-time, in-full deliveries. Production hours lost waiting for product. Production versus goal.
