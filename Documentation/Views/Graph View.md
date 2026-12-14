The Graph View shows how all of the notes in your workspace connect to one another.

Where the [[Map View]] shows the path you took, the Graph View shows the whole workspace: every note, every [[Tags|tag]], and every [[Wiki Links|link]] to a note that doesn't exist yet. Notes that link to each other are drawn close together, so clusters of related notes become visible.

You can open the Graph View by zooming out from the [[Map View]], by clicking the graph button next to the Map View button, or with `Cmd/Ctrl+Shift+G`. Zooming back in, or pressing `Escape`, takes you back.

The Graph View is the [[Graph Lens]] of your whole workspace, which is a [[Sets|set]] of its own, shown filling the window. To see only the notes in one folder, [[Queries|query]], or tag, give that set a Graph Lens instead. It opens as a panel in the [[Thread View]], with its own filters and groups, and shows each note at the same place as the Graph View does.

# Reading the Graph
Each note is a dot. The more notes a note links to or is linked from, the larger its dot. Tags are drawn in the accent color, and links to notes that don't exist yet are drawn as hollow circles.

Links are lines between notes. Embeds are dashed, and links to tags are drawn in the accent color. If you turn on **Show Arrows** in the [[Graph|Graph settings]], each link shows which way it points.

Notes that aren't connected to anything are placed in rings around the outside of the graph.

# A Graph That Stays Put
Your graph keeps its shape. Notes stay where they are each time you open the Graph View, so over time you get to know where things live.

When your notes change, the graph grows without rearranging itself. New notes appear near the notes they link to and removed notes disappear, but no note that is already in the graph moves. New notes pulse, new links draw in, and removed notes fade away, so you can see what grew. This happens while the Graph View is open, and when you open it again after making changes elsewhere.

If you turn off **Update Graph Automatically** in the [[Graph|Graph settings]], the graph waits for you instead. A notice at the bottom tells you what changed since the graph was last laid out, for example "+3 notes, −1 link". Choose **Update**, or press `Cmd/Ctrl+Shift+U`, to add the changes, just as they would have been added automatically.

Renaming or moving a note keeps its place in the graph.

Because notes never jump around on their own, a graph that has grown for a long time can end up with notes squeezed into awkward spots. When that happens, choose **Reorganize Graph** at the bottom of the Graph Filters, or run it from the [[Command Palette]]. Tangent lays out the whole graph afresh, grouping linked notes and keeping lines from crossing where it can, and the notes glide to their new places. Because every note may move, Tangent asks before it does this.

Your layout is kept exactly as it is until you choose **Reorganize Graph**, even when a newer version of Tangent lays out graphs differently. This is intentional: the places you've come to know stay put until you decide otherwise.

The layout is saved in your workspace's `.tangent` folder. If it is ever lost, Tangent lays the graph out afresh and lets you know that notes may be in new positions.

# Moving Around
You can pan the graph by scrolling or by dragging its background, and zoom by pinching or holding `Cmd/Ctrl` while scrolling. Note names appear once you zoom in far enough; you can change how far with **Label Zoom** in the [[Graph|Graph settings]]. The **Fit Graph to Window** command brings every note the graph shows back into view, leaving out notes hidden by the filters.

Hover over a note to highlight it and the notes it connects to; everything else fades back. Keep the mouse on it for a moment to see a preview of the note; you can change how long, or turn this off, in the [[Graph|Graph settings]]. Hover over a link, away from the notes it connects, and the pointer turns into a question mark; keep it there for a moment to see the line of text the link comes from. When two notes link to each other, the line shown comes from one of them.

Right-click anywhere in the graph for a menu with **Fit Graph to Window** and **Open Graph View Documentation**. Right-clicking a note adds **Pin Highlight**.

To keep a note's connections highlighted while you look around them, right-click the note and choose **Pin Highlight**; a ring marks the pinned note. You can then hover over the notes around it without losing the highlight, and the arrow keys only move between them. Hovering over any other note highlights its connections as well, so you can see how it relates to the pinned one. To unpin it, choose **Unpin Highlight** from the note's menu, click the background, or press `Escape`.

Click a note to open it in the [[Thread View]]. Clicking a hollow circle opens that note as a virtual note, just like following a link to a note that doesn't exist yet: the note is only created once you type in it.

You can also use the keyboard. The arrow keys select a note and move between connected notes, starting from the note under your mouse or, if there is none, the note closest to the middle of the view. Press `Enter` to open the selected note, or `Space` to preview it without leaving the graph. The preview follows as you move to other notes; press `Space` or `Escape` to close it. Press `Escape` to let go of the selected note, and once nothing is selected, `Escape` takes you back to the [[Map View]].

An arrow key picks the connected note that lies most clearly in that direction, so a note sitting close to another one can be hard to reach. To reach any connected note, hold `Shift`: a ring appears around the note you're at. Use the arrow keys to move the ring between that note and the notes it connects to; each press moves it to the nearest of them in that direction, including back to where you started. Let go of `Shift` to move to the marked note, or press `Escape` first to stay where you are.

To get to another group of connected notes, or a note without connections, hold `Cmd` (`Ctrl` on Windows and Linux) instead. A faint outline appears around every group, and a stronger one around the group you're in. Each arrow key moves the strong outline to the nearest other group in that direction, with a ring on the note you would land on. Let go to move there.

# Filters and Groups
The filter button next to the search button opens the Graph Filters, where you can narrow down what the graph shows:
* **Search** finds notes whose name contains the text you type, best matches first: a name that starts with it before one that only contains it. Include a `/` to search folders too, for example `Views/`. Matching notes stay bright while the rest of the graph fades back, and as you type, the graph goes to the first match, zooming to show it with the notes it connects to. Press `Enter` to go to the next match and `Shift+Enter` to go back. Empty the search to see the whole graph again. Press `Cmd/Ctrl+F` in the graph to jump straight to the search field, and press it again, or `Escape`, to close the Graph Filters.
* **Scope** limits the graph to the notes found by a [[Query Syntax|query]], such as `Notes in [[Projects]]` or `Notes with #work`. Tags and missing notes linked from those notes are shown too.
* **Tags** and **Unresolved links** show or hide tags and links to notes that don't exist yet.
* **Orphans** shows, hides, or shows only the notes that have no connections to anything else in the current graph.

Filters never move notes around; a filtered graph shows its notes in the same places as the full graph. While a search, a scope, or one of the filters is hiding or fading notes, a dot on the filter button reminds you, even with the Graph Filters closed.

The filters and groups are saved with the workspace and shared by every window. Your zoom, position, and search are not: after a restart, the Graph View opens with all of its notes in view.

Groups color the notes that match a query. Add a group, write a query, and pick a color. A note takes the color of the first group it matches. If a group's query can't be run, for example because it isn't finished yet, the reason appears under it and the group colors nothing.

Scopes and groups both use queries, which start with what to find, usually `Notes`. Put text in quotes, such as `Notes named 'Recipes'`, and the names of folders and notes in double brackets, such as `Notes in [[Projects]]`. See [[Queries]] for more.
