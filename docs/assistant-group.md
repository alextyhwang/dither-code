# Why the Assistant group exists

The owner's T3 has two kinds of work, and the sidebar should keep them apart.

- **The bot workspace.** One personal project is run by bots. The owner asks
  for something from that project's new-thread page, and bots start their own
  top-level threads in it, with sub-threads and short-lived worker threads
  under them. The owner talks to the project and to the threads in it, not to
  the project as a list of tasks.
- **Routines.** Threads that run again on a schedule and report back (the
  sports checks, the room reservation, the inbox rules). They live in one
  thread each, in whichever project they belong to.
- **Everything else.** Regular code projects: branches, pull requests, reviews.
  T3's own list suits them as it ships: the inbox, the Working shelf, Snoozed
  and Settled. dither-code leaves that flow alone.

The Assistant group gives the bot workspace its own place without changing how
T3 handles the rest. The Assistant is the header. The threads of its project
sit under it, out of the inbox. Workers that settle themselves stay out. A
thread that settles leaves the group for T3's Settled shelf, like any other
thread. Code threads never enter the group, and nothing about them changes.

What follows from this:

- **The Assistant is the project, not a bot.** Its row, labelled
  `ASSISTANT_GROUP.label` (default **Assistant**), is dither-code's own and opens the project's new-thread draft. There is no Assistant thread. That draft's
  headline greets the owner ("Good evening, Sam", from `ownerName`) in place
  of T3's "What should we build in <project>?", with T3's project picker kept under it as a
  small line, so another project can still be chosen; other projects keep T3's
  headline.
- **Membership is by project, not by title marker.** Every active top-level
  thread of the Assistant's project belongs to the group, except routines.
  Bots don't have to tag the threads they start.
- **The order, top to bottom.** The Assistant with its non-running one-off threads
  under it, routines that just finished or need the owner, the inbox in T3's own
  order, T3's Working shelf with the Assistant project's running threads, a **Routines** section
  (whichever project each routine lives in, in groups), then T3's Snoozed and Settled
  shelves.
- **Running work stays in Working.** T3 moves a running thread to its Working
  shelf. A thread of the Assistant's project stays in that shelf as T3's own
  card, like every other project's (same inset, project line, title and
  environment line), with the Assistant name replacing its project label. When the Working shelf is closed
  and T3 renders no row, dither-code keeps the running thread hidden with that shelf
  instead of duplicating it under the Assistant. The Assistant still summarizes the running work.
- **Routines pop up when they finish.** A routine whose run T3 marks unread
  (Done), or that asks a question, wants approval or failed, sits above the
  inbox until it is read, then returns to the Routines section. The section
  header counts only the routines in the section.
- **A routine is a thread the owner lists.** Only the threads named in the
  `routines` array of `t3plus.json` are routines: by thread id (or
  `<environmentId>:<threadId>`), or by schedule id, which names the schedule's
  thread, or for a schedule that starts a new thread each run its latest run
  (not a webhook). Having a schedule never makes a thread a routine; an
  unlisted scheduled thread is an ordinary thread (under the Assistant when it is in
  the Assistant's project). A listed thread whose schedules are all off is a
  paused routine. No marker is needed: the bot feed lists them. A routine is
  named after its schedule, so renaming the
  schedule in T3 renames the routine. A thread running several differently
  named schedules (one per job) keeps its own T3 title. A thread still titled
  with the old bot marker is a routine too, named without the marker.
- **One tile per routine, drawn by dither-code.** Earlier runs of a new-thread schedule
  leave the sidebar (the open one stays). Every routine out of Working is drawn
  by dither-code under Routines, wherever T3 keeps it (inbox, Snoozed, Settled, or no
  row at all), and T3's own row is hidden in place. The drawn tile reads its
  status from T3's hidden row when there is one (live), else from the feed;
  click opens the thread and right-click opens T3's own menu for it (the event
  goes to T3's hidden row). Drawn tiles have fixed sizes, so T3 re-rendering a
  routine's row on a thread switch never moves the section.
- **Routines sit side by side in groups.** A routine joins the group of its T3
  project; a routine whose name starts with one of the owner's group names
  (Settings > dither-code > Routine groups, `settings.routines.groupRules`, default
  `ROUTINE_GROUP_RULES` in `src/personal.js`; say Reports) joins that group instead,
  across projects. The section reads like pinned chats: each group under its
  name in small muted text on the left, its routines as tiles side by side:
  three to a row, a pair spread across the row, a single one in the middle.
  A tile is the routine's 32px face and an 11px name (up to two lines) in one
  72px square, which shows hover and the open routine at the same size in
  every group; the click area is the tile's whole slot. The name drops the
  group's name and a trailing note in parentheses: "Reports · Weekly (main)"
  reads "Weekly". One badge sits on the face: what wants the owner (a dot for an
  unread result, amber for a question or approval, red for a failure), else a
  small pill with the time to the next run ("5h"). The full name, state, next
  run and last run are in the tile's tooltip.
- **Nothing moves under the pointer.** While the pointer is over the sidebar,
  routines keep the places last drawn: one that was read stays popped up, and
  a re-sort waits. New routines still appear. When the pointer leaves the
  sidebar, everything moves to its place.
- **A running routine sits in Working.** While a routine runs, T3's own row in
  the Working shelf stays there and the routine leaves the Routines section.
  With the Working shelf closed it is not drawn anywhere else. When the run
  ends it returns to Routines (or pops up if it wants the owner).
- **Routines are not settled after a run.** Each run makes T3 un-settle the
  thread anyway, and a routine that settles itself would hide its unread "New
  result", and T3 would stop rendering its row, so its tile would fall back to
  the feed, which updates every two minutes. A routine someone settles still
  shows under Routines and opens without moving the sidebar.
- **A routine answers "is this loop healthy?"** Its line (a popped routine's
  second line, a tile's tooltip) is its state and its next run: a question or
  approval, `Last run failed · next 9:00 PM`, `New result · next …` (T3's
  unread Done), `Running now`, `Paused` (schedules exist, none on), else
  `Next tomorrow 9:00 AM`. The tooltip adds the last run's age. The line comes
  from row status and schedule metadata only, never message text.
- **Ordered by attention.** Needs you (a request, or a failed run) first, then
  unread results, running, quiet ones by next run, paused last; a group sits
  where its first routine would. Popped rows that are quiet or paused recede
  until hovered or open; tiles keep one strength, with paused faces greyed.
  The Routines header folds the section like T3's shelves; folded, the open
  routine and those that need you, failed or have an unread result stay.
- **The face says who, and whether it is working.** Every routine has a face.
  While the routine runs (Working, or Waiting on its sub-threads) it plays the
  working face; otherwise it is the same still face in every state, and a
  paused routine's face is greyed. The Assistant's own face plays the working
  face while any of its threads runs. T3's status icon and the second line
  carry the other states.
- **Running rows read at one strength.** T3 fades a thread you have seen to
  70% while it works, but not while it waits on its sub-threads; dither-code removes
  that fade, so Working and Waiting rows look the same.
- **T3's rows stay T3's.** Click, hover card, right-click menu and status keep
  working. The Assistant's threads sit flush under its row (no folder indent).
  With Title first (the default) they are title-first rows like every other
  thread: the title and time, then the project icon with the computer and agent icons;
  no project name, because they all share the project. With Title first off
  they are one line (icon, title, agent icon, time). In Working, Snoozed and
  Settled they keep T3's card, with the Assistant's name as the project name.
- **The Assistant's row summarizes its threads.** Its second line prioritizes
  approvals and questions, then running work and the open-thread count. With
  nothing pending it says All caught up. Done checks stay on the threads.
  Folded, threads that want the owner (unread done, a question, failed) stay
  visible until read.
- **Snoozed and Settled keep their threads.** A thread T3 snoozes or settles
  stays there; worker threads stay where T3 puts them (the inbox or Working).
  Those rows read as the Assistant's: its name replaces the project name (the
  name only, never the title, whichever line T3 puts them on). dither-code draws no
  face there: the row keeps the project's own T3 icon.
- **One group, hardcoded for now.** The project, the owner's name and the
  worker title prefixes are `ASSISTANT_GROUP` in `src/personal.js`
  (`server/feedconfig.py` repeats the project id). Its `botThreadId` is the
  Assistant's key for its face and profile membership (an old router bot's
  thread id works, so its settings carry over); T3's row for that thread, if
  it shows, is hidden.
- **Read-only, like the rest of dither-code.** The group never renames, pins, settles
  or moves anything in T3; hidden rows are only hidden in this page.

## How it works

- Membership: the Assistant's threads are the active top-level threads of its
  project in T3's inbox, except worker threads whose title starts with one of
  `skipTitlePrefixes`. A thread not in the feed yet joins when its row's project
  name is the project's T3 title (from the feed).
- Opening the Assistant (`src/assistantHome.js`): dither-code reads T3's draft store
  (`t3code:composer-drafts:v1` in the page's localStorage, never written) for
  the project's unsent draft and opens `/draft/<key>`. With none, it presses
  T3's sidebar New thread button and chooses the project in T3's "New thread
  in" palette, so T3 opens or makes the project's draft and no other draft is
  touched. If T3 opens a draft without the palette (a sidebar scoped to one
  project), the draft's own project picker is used, only while it is empty.
- Order: T3's rows are reordered with CSS `order`, never DOM moves. T3's own
  items are 0 (the inbox and the Working shelf). The Assistant and popped
  routines are negative, the Routines section is 10000 and up, and T3's list
  items from its first shelf after Working (Snoozed or Settled) to the end are
  20000 (`data-t3plus-group="later"`), so they keep T3's sequence below the
  Routines. The inbox has no header of its own.
- Routines: `server/publish_bot_feed.py` reads only the `routines` list of
  `t3plus.json` (in the feed folder) and lists each listed thread's next run,
  last run time and result (`ok` or `failed`) and `paused`, read from T3's
  `scheduled_tasks` (never the prompt), with `routine: true` and its name. T3
  keeps a failed scheduled run's status until the next scheduled run, so a
  failure that was retried in the routine's thread, and whose newest run
  completed after it, is listed as `ok`. T3 does not record which thread a new-thread run started; it titles the run
  after the schedule, so the publisher takes the newest listed thread with that
  title in the schedule's project as the routine and lists the older ones in
  `routineRuns`. Each routine also carries its project's T3 title
  (`projectTitle`), the name of its group. The section is one dither-code `<li>` (the
  shelf, which holds the groups) ordered with CSS `order` like
  the Assistant's; its tiles are kept by routine, and its groups are rebuilt
  only when what they hold changes. The Routines header is a dither-code `<li>` with a
  button and counts the routines a profile shows.
- Sidebar position: opening a thread from a dither-code row makes T3 scroll its own row
  into view, which for a settled routine is the hidden copy in the Settled shelf
  at the bottom. dither-code undoes that scroll for a moment after the click, unless the
  owner scrolls first.
- Feed: `server/publish_bot_feed.py` adds the Assistant project's active threads,
  their sub-thread counts and the project's T3 title to `t3plus-bots.json`.
- Bot list: the bots in Settings are the feed's routines plus the bots this
  browser saw or styled, minus those of the feed's environment it no longer
  lists (`isOldBot` in `src/botFeed.js`). Each feed load drops those from the
  remembered list; the Assistant's id and saved faces stay, and a feed with no
  bots clears nothing.
- Fold state: the Assistant's and the Routines' open or closed state is remembered
  in this browser.
