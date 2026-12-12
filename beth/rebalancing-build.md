# Build the rebalancing automation: step by step

Paste this into Claude or Copilot and work through it one step at a time. Talk to your computer; you do not need to type it all.

## Step 1. Write down past decisions (week 1)

Create a SharePoint list called **Rebalancing decisions** with these columns:
Date, From store, To store, Category, Quantity, Reason, Who decided, Result (on time, late, short).

Ask Claude: "Interview me about the last 20 transfers Fitz and I made. Fill one row per transfer."

## Step 2. Track stock and needs each morning (week 1)

Create a second list, **Daily stock and needs**:
Store, Category, Usable stock, Planned production hours, Processing rate, Needed by time.

Start with one high-volume donation door and one receiving store.

## Step 3. Turn the log into rules (week 2)

Ask Claude: "Read the Rebalancing decisions list. Write the rules we follow, in plain English. List the cases where we used judgment."

Review the rules with Fitz. Fix anything wrong.

## Step 4. Draft the plan every morning (week 2)

In Power Automate, make a scheduled flow for 6:00 AM:
1. Read both lists.
2. Apply the rules from step 3.
3. Send the judgment calls to Copilot with the decision log.
4. Post a draft transfer plan to a Teams channel, one card per move, with Approve and Edit.

## Step 5. Approve and learn (weeks 3 to 6)

You or Fitz approve each morning. Every approval or edit writes a new row to the decision log. Watch the three measures: on-time in-full, production hours lost waiting, production versus goal.

## Step 6. Hand off to the OMS (when ready)

Once drafts need few edits, the OMS creates the transfer, assigns the truck and tracks the scans. People see only the exceptions.
