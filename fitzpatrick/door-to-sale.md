# Door to sale: getting started

This is the starting point for Andy's AI, not a finished plan. Talk it through at https://goodwill.thriftly.com/fitzpatrick, push back on anything that's wrong, and leave with your updated plan. Then take that plan to the AI of your choice to design the reports. Copilot Pages can draw interactive charts and dashboards from a prompt.

## What you wrote (summary of your one-pager)

Product gets handled several times before it sells, which raises labor cost. Too much inventory sits in storage, which delays the sales floor and eats space. Stores aren't linked, so inventory can't move to where it sells best. Nobody can see product from donation to final disposition, so bottlenecks are hard to find. Good, Better, Best is trained and run differently from store to store. Your ideal: a product movement system from donation to sale or disposition, linked stores, product sent straight to the right channel, real-time tracking, and dashboards that improve flow, sales and labor cost.

## What Andy heard

Product gets handled too many times and sits in storage too long. Stores aren't linked, so product doesn't move to where it sells. Nobody can see product from donation to final disposition. So donated goods earn less than they could.

Is that right? If not, tell Andy's AI what's different, and start from your version.

## What the OMS gives you

The order management system Thriftly is building with Marion puts a label on every Gaylord and bin. Each time a container lands somewhere, it gets two scans: the place, then the container. So you can count how many times each container is handled and see where it waits. It tracks containers, not single items. Two scans at one stop are one handling event, not two. Define what counts as a touch before you chart it.

## Yours to design

You design the reporting. Thriftly builds what you design into the OMS.

1. **Describe your first report.** A histogram of how many times each Gaylord is handled, with a filter for Gaylord type. Plan it here with Andy's AI. Then give the plan to the AI of your choice (Copilot Pages works), look at what it draws, and correct it until it's right.
2. **Find the worst cases.** Which Gaylord types get handled most? Where do they stop? Which stops are just storage?
3. **Cut touches.** For each high-touch path, what would handling it once look like? Check every idea against how trucks are loaded and unloaded.
4. **Model it in Excel.** Give your AI your history of supply and demand by day and by location. Build a simple model of where product should go. Change it until it matches what you know. Later it moves into the OMS.

## Keep the design consistent

Every report should look like the Marion dashboards Andy's team already designed: https://claude.ai/artifact/JoZybKC8ptv1xXjRCwJxiX
Paste these rules into the AI you design with, so it follows them:

- Colors: brand navy #1A4790, ink #12284C, accent blue #2E6FD6, orange rule #E89831, page #EBF0F9, lines #DCE3EE, muted text #55606F. Good #2E9E5B, watch #E8A33D, problem #D64550.
- Font: Segoe UI only. Plain words. No emoji, no exclamation marks.
- Label data directly. No legends, no 3D, no gridline clutter.
- One message per chart, written as the chart title.

## Build it so Power BI can show it

The OMS reports end up in Power BI, so design within what Power BI does well:

- Standard visuals only: column and bar charts, lines, tables, cards and slicers. A histogram is a column chart of binned counts.
- Filters are slicers, such as Gaylord type, store, week.
- Every number comes from a scan table: one row per scan with container ID, type, place, time and who scanned. Ask for measures that can be calculated from that.
- Keep each page to one question and five visuals or fewer.

## Other reports to consider

- Days from a full label to production or sale, by type and store
- Where containers wait longest
- Containers that move back and forth
- Truck fill against Gaylord spots
- Shorts by reason and stop
- Minutes per stop for loading and unloading

## Questions for the coach to ask

What counts as a touch? Which Gaylord types matter most? How many touches is the right number? When you see a Gaylord with seven touches, who acts on it? What supply and demand history do you keep today, and where?

## Measure

Touches per Gaylord. Days in storage. Then the three you named: flow, sales and labor cost.

Good, Better, Best is covered with Beth Whitaker. Beth Whitaker owns delivery timing; you own touch reporting. Both use the same supply and demand model.

Talk these through with your computer. You don't need to type it all.
