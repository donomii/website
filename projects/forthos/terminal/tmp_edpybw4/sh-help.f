\ sh-help.f -- Navigable shell help and the user-facing command catalogue.
\
\ Help records are kept as small delimited tables so the same usage, summary,
\ and example serve topic listings and command-specific help. The shell still
\ prints ordinary human text; record boundaries do not become console control
\ bytes.

6 constant SH_HELP_TOPIC_COUNT
4 constant SH_HELP_FIELDS
6 constant SH_HELP_PAGE_RECORDS

variable sh-help-topic-index
variable sh-help-page-index
variable sh-help-page-open
variable sh-help-all-index
variable sh-help-catalog-address
variable sh-help-catalog-length
variable sh-help-catalog-index
variable sh-help-record-start
variable sh-help-record-length
variable sh-help-record-count
variable sh-help-skip-count
variable sh-help-page-count
variable sh-help-field-index
variable sh-help-field-number
variable sh-help-field-start
variable sh-help-field-length
variable sh-help-found
variable sh-help-name-address
variable sh-help-name-length
variable sh-help-usage-address
variable sh-help-usage-length
variable sh-help-summary-address
variable sh-help-summary-length
variable sh-help-example-address
variable sh-help-example-length

variable sh-help-output-stop

: sh-help-interrupted? ( -- flag )
  sh-help-output-stop @ dup if execute else drop 0 then ;

: sh-help-output-line ( address length -- )
  sh-help-interrupted? if 2drop else type cr then ;

\ Each record is command|usage|summary|example followed by line feed.
: sh-help-files-catalog ( -- address length )
  s" edit|edit PATH|arrows move; Ctrl-S save; Ctrl-Q quit; Ctrl-X discard|edit /notes.txt\x0aledit|ledit PATH|line editor; :save writes; :quit exits|ledit /notes.txt\x0apwd|pwd|print the current directory|pwd\x0acd|cd [PATH]|change directory; no path prints it|cd /bin\x0als|ls [PATH]|list a directory|ls /\x0adir|dir [PATH]|list a directory|dir /\x0acat|cat PATH|print a file|cat /hello.txt\x0atype|type PATH|print a file|type /hello.txt\x0astat|stat PATH|show directory or file size|stat /bin/hello.f\x0aremount|remount|reprobe root after media change; close open handles first|remount\x0awrite|write PATH [TEXT]|create or replace a file|write /tmp/x hello\x0amd|md PATH|create a directory|md /tmp\x0amkdir|mkdir PATH|create a directory|mkdir /tmp\x0ard|rd PATH|remove an empty directory|rd /tmp\x0armdir|rmdir PATH|remove an empty directory|rmdir /tmp\x0adel|del PATH|delete a file|del /tmp/x\x0aerase|erase PATH|delete a file|erase /tmp/x\x0aren|ren OLD NEW|rename a file or directory|ren /tmp/a /tmp/b\x0arename|rename OLD NEW|rename a file or directory|rename /tmp/a /tmp/b\x0arun|run [PATH]|start a task; default /bin/hello.f|run /bin/hello.f\x0arunpane|runpane PANE [PATH]|pane 1..4; default /bin/hello.f|runpane 2 /bin/hello.f\x0a" ;

: sh-help-tasks-catalog ( -- address length )
  s" jobs|jobs|list owned child tasks and results|jobs\x0atask|task HANDLE|show one task record|task 257\x0await|wait HANDLE|reclaim a child; Ctrl-C cancels waiting|wait 257\x0akill|kill HANDLE|request termination of a child|kill 257\x0adetach|detach HANDLE|release a child without terminating it|detach 257\x0arestart|restart HANDLE|reload a dead ordinary run task|restart 257\x0aps|ps [next]|list all tasks; next continues|ps next\x0apoll|poll HANDLE|show a child without waiting|poll 257\x0areap|reap|reclaim completed owned children|reap\x0agroup|group GROUP-HANDLE|inspect a program and descendants; groupnext continues|group 257\x0agroupnext|groupnext|continue the current group page|groupnext\x0akillgroup|killgroup GROUP-HANDLE|cancel every task in your owned group|killgroup 257\x0a" ;

: sh-help-system-catalog ( -- address length )
  s" hibernate|hibernate|save encrypted desktop state and stop; restart run-desktop.sh to resume|hibernate\x0asleep|sleep [SECONDS/status]|pause muk with automatic wake; default 5 seconds; status shows progress|sleep 5\x0asugar|sugar|launch the standalone Sugar desktop application; ^Q or q quits to shell|sugar\x0assh|ssh USER@HOST [PORT]|remote shell; default port 22; hidden password; Ctrl-Q disconnects, Ctrl-C interrupts|ssh guest@10.0.2.2\x0aclock|clock [HH:MM[:SS]]|show or set local time; reset clears it|clock 18:30\x0acolourclock|colourclock [on/off/status]|daily screen colour; off restores console|colourclock on\x0aevents|events|watch focused input records; Ctrl-C stops|events\x0abeep|beep|play a short tone|beep\x0atime|time|show high-resolution elapsed nanoseconds|time\x0artc|rtc|show the P4 low-power clock source, rate, and raw ticks|rtc\x0arng|rng|show eight random bytes|rng\x0atemp|temp|read the P4 chip temperature in degrees Celsius|temp\x0abattery|battery|estimate P4 battery-terminal voltage in millivolts|battery\x0anet|net|show the Ethernet MAC address|net\x0adns|dns HOST|resolve a hostname to an IPv4 address|dns example.com\x0aweb|web HOST[:PORT][/PATH]|fetch one page as plain text; web NUMBER follows a listed link|web 10.0.2.2:8080/\x0awifi|wifi [NETWORK NAME]|show tablet Wi-Fi status or start connecting|wifi\x0awifi-cancel|wifi-cancel|stop a pending tablet Wi-Fi connection|wifi-cancel\x0apci|pci|list PCI functions|pci\x0ausb|usb|list devices; on P4 use usb status for the result|usb\x0ausb-host-on|usb-host-on|take USB-C for powered HID; on P4 check usb status|usb-host-on\x0ausb-host-off|usb-host-off|restore the USB console; on P4 check usb status|usb-host-off\x0able|ble|show Bluetooth controller status|ble\x0able-scan|ble-scan|passively scan for one second; Ctrl-C stops|ble-scan\x0agpu|gpu|test display text; gpu status reports P4 draw completion|gpu\x0aui|ui|show console and pointer state|ui\x0acrashlog|crashlog|show retained crash state|crashlog\x0airq|irq|show device interrupt counts|irq\x0areboot|reboot|restart the machine|reboot\x0aoff|off|power off the machine|off\x0aupdate|update|show verified pending update state|update\x0aupdateget|updateget|download and verify an inactive image|updateget\x0aupdatecancel|updatecancel|cancel a pending update|updatecancel\x0aupdatetry|updatetry|try boot a verified inactive image|updatetry\x0aupdatecommit|updatecommit|commit a healthy trial boot|updatecommit\x0aservices|services [next/ID]|show bindings; next continues|services 1\x0asystem|system|show the machine inspection report|system\x0aresources|resources HANDLE|show task waits, RPC deadlines and owned resources|resources 257\x0aqueue|queue PORT|show occupied and free IPC cells|queue 12\x0asupervise|supervise SERVICE PATH|start a service with at most three automatic restarts|supervise 6 /service.f\x0asupervisor|supervisor SERVICE|inspect restart state, failure and tick backoff|supervisor 6\x0aunsupervise|unsupervise SERVICE|disable restarts and stop your managed service|unsupervise 6\x0a" ;

: sh-help-console-catalog ( -- address length )
  s" rogue|rogue|enter the ASCII workspace; Ctrl-G returns from Terminal or a foreground program|rogue\x0adashboard|dashboard|open Files, Apps, Settings and Terminal|dashboard\x0amanager|manager|launch apps and manage the system and power|manager\x0ascreens|screens|show the active virtual console|screens\x0ascreen|screen N|switch to console 1 through 4|screen 2\x0anextscreen|nextscreen|switch to the following console|nextscreen\x0apanes|panes|list text panes|panes\x0asplitv|splitv|split this pane left and right|splitv\x0asplith|splith|split this pane top and bottom|splith\x0anextpane|nextpane|focus the next pane|nextpane\x0agrowv|growv|move a vertical boundary one column|growv\x0ashrinkv|shrinkv|move a vertical boundary one column|shrinkv\x0agrowh|growh|move a horizontal boundary one row|growh\x0ashrinkh|shrinkh|move a horizontal boundary one row|shrinkh\x0ahistory|history|list eight recent shell commands|history\x0arecall|recall NUMBER|edit a saved command without running it|recall 1\x0aclear|clear|clear the current graphical pane|clear\x0a" ;

: sh-help-forth-catalog ( -- address length )
  s" help|help [TOPIC/COMMAND]|browse grouped command help|help tasks\x0aver|ver|show the shell version|ver\x0aecho|echo TEXT|print text without interpretation|echo hello\x0aforth|forth|evaluate linked Forth words until bye|forth\x0abye|bye|leave the Forth evaluator|bye\x0abind|bind SERVICE HANDLE|bind a task to a dynamic application service|bind 6 257\x0acall|call SERVICE VALUE|call scalar opcode 1; kernel deadline; Ctrl-C cancels|call 6 42\x0a" ;

: sh-help-output-catalog ( -- address length )
  s" pipeline|help pipeline|typed ps/services/pci records; filtering, sorting, JSON|help pipeline\x0awhere|where FIELD OP VALUE|pipeline filter; = != < <= > >=; state names and true/false|help pipeline\x0asort|sort FIELD [desc]|pipeline numeric sort; ascending by default; desc reverses|help pipeline\x0ajson|json|last pipeline stage; one typed JSON object per line|help pipeline\x0atable|table|last pipeline stage; default space-separated columns|help pipeline\x0a" ;

\ Describe typed fields, bounded stages, output defaults and cancellation without requiring text parsing.
: sh-help-pipeline ( -- )
  s" ps | where state = runnable | sort hart | json" sh-help-output-line
  s" services | where owner != 0 | sort id" sh-help-output-line
  s" pci | sort vendor desc | table" sh-help-output-line
  s" ps fields: handle state hart parent control cleanup name" sh-help-output-line
  s" Name: copied UTF-8 label; case-sensitive sort and where comparisons." sh-help-output-line
  s" Quote names containing spaces or pipes; quotes have no escape conversion." sh-help-output-line
  s" services fields: id owner busy (true/false)" sh-help-output-line
  s" pci fields: bdf vendor device class" sh-help-output-line
  s" Numbers: unsigned decimal or 0x hex. State: ps labels." sh-help-output-line
  s" Up to 32 task/PCI rows; services includes every registry slot." sh-help-output-line
  s" Up to four where/sort stages, optional final table/json." sh-help-output-line
  s" Table and ascending sort are defaults. Ctrl-C cancels collection." sh-help-output-line
  s" JSON preserves numbers, booleans and state strings; no text parsing." sh-help-output-line ;

\ Return one byte in the currently selected catalog record.
: sh-help-record-byte ( index -- character )
  sh-help-catalog-address @ sh-help-record-start @ + + c@ ;

\ Return one byte at an absolute catalog offset while finding a record.
: sh-help-catalog-byte ( index -- character )
  sh-help-catalog-address @ + c@ ;

\ Compare one literal with the parsed first argument and reject a second one.
: sh-help-argument? ( address length -- flag )
  sh-rest-length @ 0= if
    sh-argument?
  else
    2drop 0
  then ;

\ Advance to the next nonempty record in the selected catalog.
: sh-help-next-record? ( -- flag )
  sh-help-catalog-index @ sh-help-catalog-length @ u< if
    sh-help-catalog-index @ sh-help-record-start !
    begin
      sh-help-catalog-index @ sh-help-catalog-length @ u< if
        sh-help-catalog-index @ sh-help-catalog-byte 10 <>
      else
        0
      then
    while
      sh-help-catalog-index @ 1+ sh-help-catalog-index !
    repeat
    sh-help-catalog-index @ sh-help-record-start @ - sh-help-record-length !
    sh-help-catalog-index @ sh-help-catalog-length @ u< if
      sh-help-catalog-index @ 1+ sh-help-catalog-index !
    else
      sh-help-catalog-index @ sh-help-catalog-index !
    then
    sh-help-record-length @ 0= 0=
  else
    0
  then ;

\ Advance to one field, stopping at the record's bounded length.
: sh-help-next-field? ( -- flag )
  sh-help-field-index @ sh-help-record-length @ u< if
    sh-help-field-index @ sh-help-field-start !
    begin
      sh-help-field-index @ sh-help-record-length @ u< if
        sh-help-field-index @ sh-help-record-byte 124 <>
      else
        0
      then
    while
      sh-help-field-index @ 1+ sh-help-field-index !
    repeat
    sh-help-field-index @ sh-help-field-start @ - sh-help-field-length !
    sh-help-field-index @ sh-help-record-length @ u< if
      sh-help-field-index @ 1+ sh-help-field-index !
    else
      sh-help-field-index @ sh-help-field-index !
    then
    -1
  else
    0
  then ;

\ Save the current field in the fixed command metadata record.
: sh-help-save-field ( -- )
  sh-help-catalog-address @ sh-help-record-start @ +
  sh-help-field-start @ +
  sh-help-field-length @
  sh-help-field-number @ 0= if
    sh-help-name-length ! sh-help-name-address !
  else
    sh-help-field-number @ 1 = if
      sh-help-usage-length ! sh-help-usage-address !
    else
      sh-help-field-number @ 2 = if
        sh-help-summary-length ! sh-help-summary-address !
      else
        sh-help-example-length ! sh-help-example-address !
      then
    then
  then ;

\ Decode the four fields of the current command record.
: sh-help-capture-record ( -- )
  0 sh-help-field-index !
  0 sh-help-field-number !
  begin sh-help-field-number @ SH_HELP_FIELDS u< while
    sh-help-next-field? if
      sh-help-save-field
      sh-help-field-number @ 1+ sh-help-field-number !
    else
      SH_HELP_FIELDS sh-help-field-number !
    then
  repeat ;

\ Print one captured record in the compact topic-list form.
: sh-help-print-record ( -- )
  sh-help-usage-address @ sh-help-usage-length @ type
  cr ;

\ Print every record in one topic catalog.
: sh-help-print-catalog ( address length -- )
  sh-help-catalog-length ! sh-help-catalog-address !
  0 sh-help-catalog-index !
  begin sh-help-interrupted? if 0 else sh-help-next-record? then while
    sh-help-capture-record
    sh-help-usage-address @ sh-help-usage-length @ type
    s"  -- " type
    sh-help-summary-address @ sh-help-summary-length @ type cr
  repeat ;

\ Find the requested command and retain its usage, summary, and example.
: sh-help-scan-command-catalog ( address length -- )
  sh-help-catalog-length ! sh-help-catalog-address !
  0 sh-help-catalog-index !
  begin
    sh-help-found @ 0= if sh-help-next-record? else 0 then
  while
    0 sh-help-field-index !
    0 sh-help-field-number !
    sh-help-next-field? if
      sh-help-catalog-address @ sh-help-record-start @ +
      sh-help-field-start @ + sh-help-field-length @
      sh-help-argument? if
        sh-help-capture-record
        -1 sh-help-found !
      else
        0 sh-help-found !
      then
    else
      -1 sh-help-found !
    then
  repeat ;

\ Search the filesystem, task, and system groups for one command argument.
: sh-help-find-command-low? ( -- flag )
  sh-help-files-catalog sh-help-scan-command-catalog
  sh-help-found @ if
    -1 exit
  else
    sh-help-tasks-catalog sh-help-scan-command-catalog
  then
  sh-help-found @ if
    -1
  else
    sh-help-system-catalog sh-help-scan-command-catalog
    sh-help-found @
  then ;

\ Search the console, Forth, and output groups for one command argument.
: sh-help-find-command-high? ( -- flag )
  sh-help-console-catalog sh-help-scan-command-catalog
  sh-help-found @ if
    -1 exit
  else
    sh-help-forth-catalog sh-help-scan-command-catalog
  then
  sh-help-found @ if
    -1
  else
    sh-help-output-catalog sh-help-scan-command-catalog
    sh-help-found @
  then ;

\ Search all groups for one command argument.
: sh-help-find-command? ( -- flag )
  0 sh-help-found !
  sh-help-find-command-low? if
    -1
  else
    sh-help-find-command-high?
  then ;

\ Return one of the first three topic catalogs.
: sh-help-topic-catalog-low ( index -- address length )
  dup 0= if drop sh-help-files-catalog else
    dup 1 = if drop sh-help-tasks-catalog else
      drop sh-help-system-catalog
    then
  then ;

\ Return one of the last three topic catalogs.
: sh-help-topic-catalog-high ( index -- address length )
  dup 3 = if drop sh-help-console-catalog else
    dup 4 = if drop sh-help-forth-catalog else
      drop sh-help-output-catalog
    then
  then ;

\ Return the catalog belonging to one bounded topic number.
: sh-help-topic-catalog ( index -- address length )
  dup 3 u< if
    sh-help-topic-catalog-low
  else
    sh-help-topic-catalog-high
  then ;

\ Print one of the first three topic names for a page header.
: sh-help-topic-name-low ( index -- )
  dup 0= if drop s" files" type else
    dup 1 = if drop s" tasks" type else
      drop s" system" type
    then
  then ;

\ Print one of the last three topic names for a page header.
: sh-help-topic-name-high ( index -- )
  dup 3 = if drop s" console" type else
    dup 4 = if drop s" forth" type else
      drop s" output" type
    then
  then ;

\ Print a stable topic name for page headers.
: sh-help-topic-name ( index -- )
  dup 3 u< if
    sh-help-topic-name-low
  else
    sh-help-topic-name-high
  then ;

\ Count bounded records, including one explanatory page for an empty catalogue.
: sh-help-topic-page-count ( index -- pages )
  sh-help-topic-catalog sh-help-catalog-length ! sh-help-catalog-address !
  0 sh-help-catalog-index !
  0 sh-help-record-count !
  begin sh-help-next-record? while
    sh-help-record-count @ 1+ sh-help-record-count !
  repeat
  0 sh-help-page-count !
  begin sh-help-record-count @ while
    sh-help-record-count @ SH_HELP_PAGE_RECORDS u< if
      0 sh-help-record-count !
    else
      sh-help-record-count @ SH_HELP_PAGE_RECORDS - sh-help-record-count !
    then
    sh-help-page-count @ 1+ sh-help-page-count !
  repeat
  sh-help-page-count @ 0= if 1 else sh-help-page-count @ then ;

\ Print one bounded topic page, leaving room for the navigation prompt.
: sh-help-print-topic-page ( index page -- )
  -1 sh-help-page-open !
  sh-help-page-index ! sh-help-topic-index !
  sh-help-interrupted? if exit else 0 drop then
  sh-help-topic-index @ sh-help-topic-name s"  commands" type cr
  sh-help-topic-index @ 5 = if
    s" output uses ordinary text through the structured console" sh-help-output-line
    s" inspection records keep stable labels for future machine formats" sh-help-output-line
  else
    sh-help-topic-index @ sh-help-topic-catalog
    sh-help-catalog-length ! sh-help-catalog-address !
    0 sh-help-catalog-index !
    sh-help-page-index @ SH_HELP_PAGE_RECORDS * sh-help-skip-count !
    begin sh-help-skip-count @ while
      sh-help-next-record? if
        sh-help-skip-count @ 1- sh-help-skip-count !
      else
        0 sh-help-skip-count !
      then
    repeat
    0 sh-help-record-count !
    begin
      sh-help-record-count @ SH_HELP_PAGE_RECORDS u< sh-help-interrupted? 0= and if
        sh-help-next-record?
      else
        0
      then
    while
      sh-help-capture-record
      sh-help-print-record
      sh-help-record-count @ 1+ sh-help-record-count !
    repeat
  then
  s" help NAME | help next/back" sh-help-output-line ;

\ Print the first bounded page of a topic.
: sh-help-print-topic ( index -- )
  0 sh-help-page-index !
  sh-help-page-index @ sh-help-print-topic-page ;

\ Select files or tasks, retaining the first page.
: sh-help-select-topic-low? ( -- flag )
  s" files" sh-help-argument? if
    0 sh-help-topic-index ! 0 sh-help-page-index ! -1
  else
    s" tasks" sh-help-argument? if
      1 sh-help-topic-index ! 0 sh-help-page-index ! -1
    else
      0
    then
  then ;

\ Select system or console, retaining the first page.
: sh-help-select-topic-middle? ( -- flag )
  s" system" sh-help-argument? if
    2 sh-help-topic-index ! 0 sh-help-page-index ! -1
  else
    s" console" sh-help-argument? if
      3 sh-help-topic-index ! 0 sh-help-page-index ! -1
    else
      0
    then
  then ;

\ Select forth or output, retaining the first page.
: sh-help-select-topic-high? ( -- flag )
  s" forth" sh-help-argument? if
    4 sh-help-topic-index ! 0 sh-help-page-index ! -1
  else
    s" output" sh-help-argument? if
      5 sh-help-topic-index ! 0 sh-help-page-index ! -1
    else
      0
    then
  then ;

\ Select a named topic, retaining its first page.
: sh-help-select-topic? ( -- flag )
  sh-help-select-topic-low? if
    -1
  else
    sh-help-select-topic-middle? if
      -1
    else
      sh-help-select-topic-high?
    then
  then ;

\ Print the concise default help index.
: sh-help-overview ( -- )
  0 sh-help-page-open !
  s" shell help" sh-help-output-line
  s" edit PATH - text editor" sh-help-output-line
  s" arrows edit; Up/Down history" sh-help-output-line
  s" Home/End move; Del deletes" sh-help-output-line
  s" Tab completes commands or paths" sh-help-output-line
  s" [suffix] previews history" sh-help-output-line
  s" Right at end accepts it" sh-help-output-line
  s" Ctrl-U clears; Ctrl-C cancels" sh-help-output-line
  s" files    editing and paths" sh-help-output-line
  s" tasks    inspection and control" sh-help-output-line
  s" system   devices and services" sh-help-output-line
  s" console  panes and history" sh-help-output-line
  s" forth    evaluator" sh-help-output-line
  s" output   report conventions" sh-help-output-line
  s" help NAME | help next/back" sh-help-output-line ;

\ Move to the next bounded page, then the next topic, wrapping at the end.
: sh-help-next ( -- )
  sh-help-page-open @ 0= if
    0 0 sh-help-print-topic-page exit
  else
    sh-help-topic-index @ sh-help-topic-page-count sh-help-page-count !
  then
  sh-help-page-index @ 1+ sh-help-page-index !
  sh-help-page-index @ sh-help-page-count @ u< if
    sh-help-topic-index @ sh-help-page-index @ sh-help-print-topic-page
  else
    0 sh-help-page-index !
    sh-help-topic-index @ 1+ dup SH_HELP_TOPIC_COUNT u< if
      sh-help-topic-index !
    else
      drop 0 sh-help-topic-index !
    then
    sh-help-topic-index @ sh-help-page-index @ sh-help-print-topic-page
  then
  ;

\ Move to the previous bounded page, then the previous topic, wrapping back.
: sh-help-back ( -- )
  sh-help-page-open @ 0= if
    SH_HELP_TOPIC_COUNT 1- dup sh-help-topic-page-count 1-
    sh-help-print-topic-page exit
  else
    sh-help-topic-index @ sh-help-topic-page-count sh-help-page-count !
  then
  sh-help-page-index @ if
    sh-help-page-index @ 1- sh-help-page-index !
  else
    sh-help-topic-index @ if
      sh-help-topic-index @ 1- sh-help-topic-index !
    else
      SH_HELP_TOPIC_COUNT 1- sh-help-topic-index !
    then
    sh-help-topic-index @ sh-help-topic-page-count 1- sh-help-page-index !
  then
  sh-help-topic-index @ sh-help-page-index @ sh-help-print-topic-page ;

\ Print all command records, grouped by topic.
: sh-help-all ( -- )
  0 sh-help-all-index !
  begin sh-help-all-index @ SH_HELP_TOPIC_COUNT u< sh-help-interrupted? 0= and while
    sh-help-all-index @ sh-help-topic-name cr
    sh-help-all-index @ sh-help-topic-catalog sh-help-print-catalog
    sh-help-all-index @ 1+ sh-help-all-index !
  repeat ;

: sh-help-detail-line ( value length label length -- )
  sh-help-interrupted? if 2drop 2drop else type type cr then ;

\ Print one command's full metadata record.
: sh-help-command-detail ( -- )
  sh-help-name-address @ sh-help-name-length @ s" command: " sh-help-detail-line
  sh-help-usage-address @ sh-help-usage-length @ s" usage:   " sh-help-detail-line
  sh-help-summary-address @ sh-help-summary-length @ s" summary: " sh-help-detail-line
  sh-help-example-address @ sh-help-example-length @ s" example: " sh-help-detail-line ;

\ Handle the bounded navigation words accepted after help.
: sh-help-navigation? ( -- flag )
  s" next" sh-help-argument? if
    sh-help-next -1
  else
    s" back" sh-help-argument? if
      sh-help-back -1
    else
      s" all" sh-help-argument? if
        sh-help-all -1
      else
        0
      then
    then
  then ;

\ Handle a topic page or a full command record.
: sh-help-topic-or-command ( -- )
  sh-help-select-topic? if
    sh-help-topic-index @ sh-help-page-index @ sh-help-print-topic-page
  else
    sh-help-find-command? if
      sh-help-command-detail
    else
      s" usage: help [TOPIC|COMMAND|next|back|all]" sh-help-output-line
    then
  then ;

\ Dispatch the argument-bearing help language after sh-parse-line ran.
: sh-help-command ( -- )
  s" pipeline" sh-help-argument? if sh-help-pipeline exit else 0 drop then
  sh-argument-length @ 0= if
    sh-help-overview
  else
    sh-help-navigation? if
      exit
    else
      sh-help-topic-or-command
    then
  then ;
