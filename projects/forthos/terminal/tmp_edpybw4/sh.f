\ sh.f -- Interactive shell dispatch, help, prompt, and line editing.
\
\ This small command interpreter joins the parser, filesystem commands, and
\ system commands into one user-facing task. It owns no driver or filesystem
\ machinery; it edits a line, dispatches built-ins, and prints service replies.

variable sh-console-valid
variable sh-root-valid
variable sh-action-event
variable sh-action-count
variable sh-action-index
variable sh-action-valid
variable sh-saved-count
variable sh-saved-cursor
variable sh-error-entry
variable sh-browser-program
variable sh-fg-handle

create sh-saved-line
8208 allot

\ Device-service help is grouped in the shared navigable catalogue.
\ Every built-in command has accepted syntax, purpose and an example there.
: sh-help ( -- )
  ['] sh-input-output-stop? sh-help-output-stop !
  sh-help-command
  0 sh-help-output-stop ! ;

\ Print the stable interface version of this small command language.
: sh-version ( -- ) ." muk shell 1 on the Forth microkernel" cr ;

\ Print all text after echo's command token as one unquoted span.
: sh-echo ( -- )
  sh-line sh-tail-start @ + sh-tail-length @ type cr ;

\ Run a no-argument core command or print its exact usage.
: sh-core-no-argument ( execution-token -- )
  sh-no-arguments? if
    execute
  else
    drop ." this command takes no arguments" cr
  then ;

\ Dispatch help, version, and echo before consulting service command groups.
: sh-core-dispatch? ( -- flag )
  s" help" sh-command? if
    sh-help -1
  else
    s" ver" sh-command? if
      ['] sh-version sh-core-no-argument -1
    else
      s" forth" sh-command? if
        ['] shf-enter sh-core-no-argument -1
      else
        s" echo" sh-command? if sh-echo -1 else 0 then
      then
    then
  then ;

\ Group read-only inspection, application service control, and history.
: sh-management-dispatch? ( -- flag )
  sh-colour-clock-dispatch? if -1 exit else 0 drop then
  HOSTED_WIFI if sh-wifi-dispatch? if -1 exit else 0 drop then else 0 drop then
  s" sleep" sh-command? if sh-sleep-command -1 exit else 0 drop then
  s" hibernate" sh-command? if sh-hibernate-command -1 exit else 0 drop then
  sh-events-dispatch? if -1 else
    sh-inspect-dispatch? if -1 else
    sh-service-command-dispatch? if -1 else
      sh-resource-dispatch? if -1 else
        sh-group-dispatch? if -1 else
          sh-supervisor-dispatch? if -1 else sh-history-dispatch? then
        then
      then
    then
    then
  then ;

\ Dispatch core, filesystem, management, and task commands only (no built-in apps).
variable sh-workspace-command
variable sh-workspace-input
variable sh-workspace-visible

: sh-primary-dispatch? ( -- flag )
  sh-workspace-command @ dup if
    execute if -1 exit else 0 drop then
  else drop then
  sh-core-dispatch? if
    -1
  else
    sh-management-dispatch? if
      -1
    else
      sh-files-dispatch? if -1 else sh-task-dispatch? then
    then
  then ;

\ Dispatch screen, pane, and update commands in their stable order.
: sh-interaction-dispatch? ( -- flag )
  sh-screen-dispatch? if
    -1
  else
    sh-pane-dispatch? if -1 else sh-update-dispatch? then
  then ;

\ Dispatch every known command group without deepening the parser branch.
: sh-known-dispatch? ( -- flag )
  sh-primary-dispatch? if
    -1
  else
    sh-interaction-dispatch? if -1 else sh-system-dispatch? then
  then ;

\ Build /bin/<command><ext> in sh-path and return whether it is a regular file.
variable sh-bin-ext-addr
variable sh-bin-ext-len

: sh-bin-candidate? ( ext-address ext-length -- flag )
  sh-bin-ext-len ! sh-bin-ext-addr !
  sh-command-length @ 0= if 0 exit else 0 drop then
  sh-command-length @ 48 u< 0= if 0 exit else 0 drop then
  s" /bin/" sh-path swap move
  sh-line sh-command-start @ + sh-path 5 + sh-command-length @ move
  sh-bin-ext-addr @ sh-path 5 + sh-command-length @ + sh-bin-ext-len @ move
  5 sh-command-length @ + sh-bin-ext-len @ + sh-path-length !
  sh-path sh-path-length @ fs-stat64
  FS_OK = if
    2drop FS_TYPE_REGULAR =
  else
    drop 2drop 0
  then ;

: sh-try-bin-program? ( -- flag )
  s" .f" sh-bin-candidate? 0= if
    s" .muk" sh-bin-candidate? 0= if 0 exit else 0 drop then
  else 0 drop then
  s" Ctrl-G returns to the shell" foreground-program-start? if
    rogue-program-handle @ sh-fg-handle !
    -1 sh-browser-program !
  then
  -1 ;

\ Parse and dispatch one complete nonempty built-in command line, or run /bin/<cmd>.
: sh-command-dispatch ( -- )

  sh-pipeline-dispatch? if exit else 0 drop then
  sh-parse-line
  dashboard-command? if exit else 0 drop then

  sh-command-length @ 0= if
    exit
  else
    sh-known-dispatch? if
      exit
    else
      sh-try-bin-program? if
        exit
      else ." unknown command: " sh-type-command cr then
    then
  then ;

\ Send one line to the Forth evaluator or to ordinary command dispatch.
: sh-dispatch ( -- )
  sh-editor-active @ if
    sh-editor-dispatch
  else
    shf-active @ if shf-dispatch else sh-command-dispatch then
  then ;

\ Print the canonical current directory followed by the shell marker.
: sh-prompt ( -- )
  sh-browser-program @ if exit else 0 drop then
  rogue-visible? dashboard-visible? or

  if exit else 0 drop then
  sh-workspace-visible @ dup if
    execute if exit else 0 drop then
  else drop then
  sh-ssh-active @ if exit else 0 drop then
  sh-sugar-active @ if exit else 0 drop then
  sh-editor-active @ 2 = if exit else 0 drop then
  sh-editor-active @ if
    sh-editor-prompt
  else
    sh-line-console-measure shf-active @ 0= sh-line-console-draw
  then ;

\ Focus and clear the structured console while retaining explicit status.
: sh-initialize-console ( -- )
  -1 sh-console-valid !
  0 sh-pane-id !
  0 KEYS UI_EVENTS pane-bind
  pane-reply-status PANE_OK = sh-console-valid @ and sh-console-valid !
  0 pane-focus
  pane-reply-status PANE_OK = sh-console-valid @ and sh-console-valid !
  0 pane-output-on
  pane-output-mirror-on
  0 pane-clear
  pane-reply-status PANE_OK = sh-console-valid @ and sh-console-valid ! ;

\ Fresh console resources replace closed routes; workspace text and edits stay private.
: sh-restore-console ( -- flag )
  0 sh-screen-index !
  begin sh-screen-index @ SCREEN_MAX u< while
    0 sh-screen-index @ sh-screen-panes sh-screen-field!
    0 sh-screen-index @ sh-screen-initialized sh-screen-field!
    sh-screen-index @ 1+ sh-screen-index !
  repeat
  sh-screen-active @ screen-select
  screen-reply-status SCREEN_OK = if
    sh-initialize-console
    sh-screen-mark-initialized
    sh-editor-active @ 2 = if sh-edit-render else rogue-screen-redraw dashboard-screen-redraw

      sh-prompt then
    sh-console-valid @
  else 0 then ;

\ Check that the filesystem service exposes a directory at the unified root.
: sh-check-root ( -- )
  s" /" fs-path-stat FS_OK =
  swap FS_DIRECTORY = and
  sh-root-valid ! ;

\ Return true for either terminal byte convention used by Backspace and Delete.
: sh-backspace? ( character -- flag )
  dup 8 = swap 127 = or ;

\ Return true for either newline convention accepted as command submission.
: sh-return? ( character -- flag )
  dup 13 = swap 10 = or ;

\ Return true only for visible seven-bit characters accepted by the line editor.
: sh-printable? ( character -- flag )
  unicode-printable? ;

variable sh-input-packed
variable sh-input-bytes
variable sh-input-start

\ Erase one stored and echoed byte without moving before an empty line.
: sh-handle-backspace ( -- )
  sh-count @ if
    sh-count @ sh-input-start !
    sh-count @ 1- sh-count !
    begin sh-count @ if
      sh-line sh-count @ + c@ 0xc0 and 0x80 =
    else 0 then while sh-count @ 1- sh-count ! repeat
    sh-line sh-count @ + sh-input-start @ sh-count @ - utf8-decode drop drop
    unicode-width
    begin dup while 8 emit 32 emit 8 emit 1- repeat drop
  else
    exit
  then ;

16 constant SH_EMPTY_SUBMIT_BATCH

\ One clear and one present retain each blank prompt in scrollback.
: sh-submit-empty-batch ( -- )
  claim
  sh-line-console-flush-notices
  sh-line-console-submit cr
  SH_EMPTY_SUBMIT_BATCH 1-
  begin dup if sh-input-next-submit? else 0 then while
    sh-line-console-submit-prefix cr 1-
  repeat drop
  0 sh-screen-command-switched ! 0 sh-command-recalled !
  sh-line-reset -1 sh-line-console-pending !
  release ;

\ Execute the line under the output token, reset it, and print the next prompt.
: sh-submit-line ( -- )
  claim
  sh-line-console-flush-notices
  sh-editor-active @ 0= if sh-line-console-submit else 0 drop then
  cr
  sh-editor-active @ if 0 drop else sh-history-save then
  0 sh-screen-command-switched !
  0 sh-command-recalled !
  sh-dispatch
  sh-screen-command-switched @ if
    0 sh-screen-status ! sh-prompt
  else
    sh-command-recalled @ if
      sh-line-end sh-prompt
    else
      sh-count @ 0= sh-editor-active @ shf-active @ or 0= and
      sh-line-reset
      sh-events-active @ sh-input-desynchronized @ or if drop else
        \ Preserve blank entries in scrollback and defer their editable prompt.
        if -1 sh-line-console-pending ! else sh-prompt then
      then
    then
  then
  release ;

\ Record and echo one visible byte, rejecting bytes beyond the line bound.
: sh-handle-printable ( character -- )
  sh-editor-active @ 0= if
    sh-line-insert if sh-line-console-edited else 0 drop then exit
  else 0 drop then
  claim
  utf8-encode if
    sh-input-bytes ! sh-input-packed !
    sh-count @ sh-input-bytes @ + SH_LINE_BYTES 1+ u< if
      begin sh-input-bytes @ while
        sh-input-packed @ 255 and dup sh-record if emit else drop then
        sh-input-packed @ 8 rshift sh-input-packed !
        sh-input-bytes @ 1- sh-input-bytes !
      repeat
    else 0 drop then
  else 2drop then
  release ;

\ Apply editing, submission, tab normalization, or printable input behavior.
: sh-handle-edit-key ( character -- )
  dup sh-backspace? if
    drop sh-editor-active @ if
      claim sh-handle-backspace release
    else
      sh-line-backspace if sh-line-console-edited else 0 drop then
    then
  else
    dup sh-return? if
      drop sh-submit-line
    else
      dup 9 = if
        drop
        sh-editor-active @ shf-active @ or

        if 32 sh-handle-printable else claim sh-complete-tab release then
      else
        dup sh-printable? if
          sh-handle-printable
        else
          drop
        then
      then
    then
  then ;

\ Handle the legacy editor's whole-line erase byte at its compatibility edge.
: sh-handle-control? ( character -- flag )
  21 = if \ Ctrl-U erases the whole line.
    claim
    sh-editor-active @ if
      begin sh-count @ while sh-handle-backspace repeat
    else sh-line-reset shf-active @ 0= sh-line-console-draw then
    release -1
  else
    0
  then ;

\ Route a control key or an ordinary editor key through its explicit handler.
: sh-handle-key ( character -- )
  dup sh-handle-control? if drop else sh-handle-edit-key then ;

: sh-input-recovery-prompt ( -- )
  sh-input-desynchronized @ if 0 drop else sh-prompt then ;

\ Cancel the current line from a semantic action, independent of key encoding.
: sh-handle-cancel-action ( -- )
  sh-line-reset sh-line-console-note-cancel
  ['] sh-input-recovery-prompt sh-line-console-try-redraw ;

\ Semantic navigation edits the command model without evaluating a recalled line.
: sh-line-navigation ( action -- handled )
  dup INPUT_LEFT = if drop sh-line-left -1 exit else 0 drop then
  dup INPUT_RIGHT = if
    drop sh-line-cursor @ sh-count @ = shf-active @ 0= and if
      sh-line-accept-suggestion drop
    else sh-line-right then -1 exit
  else 0 drop then
  dup INPUT_HOME = if drop sh-line-home -1 exit else 0 drop then
  dup INPUT_END = if drop sh-line-end -1 exit else 0 drop then
  dup INPUT_DELETE = if drop sh-line-delete drop -1 exit else 0 drop then
  dup INPUT_PREVIOUS = if
    drop shf-active @ if 0 drop else sh-line-history-previous drop then -1 exit
  else 0 drop then
  INPUT_NEXT = if
    shf-active @ if 0 drop else sh-line-history-next drop then -1
  else 0 then ;

\ One output claim encloses each complete redraw, including pointer placement.
: sh-handle-line-action ( action -- handled )
  sh-editor-active @ if drop 0 else
    claim sh-line-navigation if shf-active @ 0= sh-line-console-draw -1 else 0 then release
  then ;

\ Adapt supported semantic editing actions at the existing byte editor boundary.
: sh-input-action-editor-key ( action -- character flag )
  dup INPUT_SUBMIT = if drop 13 -1 exit else 0 drop then
  dup INPUT_BACKSPACE = if drop 8 -1 exit else 0 drop then
  dup INPUT_ESCAPE = if drop 27 -1 exit else 0 drop then
  dup INPUT_ERASE_LINE = if drop 21 -1 exit else 0 drop then
  dup INPUT_COMPLETE = if drop 9 -1 else drop 0 0 then ;

\ Dispatch prompt resizing and supported text or editing actions.
: sh-handle-input-event ( buffer -- )
  sh-count @ sh-editor-active @ or shf-active @ or

  0= if
    dup sh-input-submit-event? if drop sh-submit-empty-batch exit else 0 drop then
  else 0 drop then
  dup input-event-kind INPUT_RESIZE = if
    drop claim sh-line-console-measure shf-active @ 0= sh-line-console-draw release exit
  else 0 drop then
  dup sh-input-cancel-event? if
    drop sh-handle-cancel-action
  else dup input-event-kind INPUT_TEXT = if
    \ Text accepts printable Unicode scalars, never action bytes in TEXT.
    0 input-event-value dup sh-printable? if
      sh-handle-edit-key
    else
      drop
    then
  else
    dup input-event-kind INPUT_ACTION = if
      0 input-event-value dup INPUT_CANCEL = if
        drop sh-handle-cancel-action
      else
        dup sh-handle-line-action if drop else
          sh-input-action-editor-key if sh-handle-key else drop then
        then
      then
    else
      sh-input-key-action dup sh-handle-line-action if drop else
        sh-input-action-editor-key if sh-handle-key else drop then
      then
    then
  then then ;

\ Preserve an unfinished typed line while a pointer action runs independently.
: sh-save-line ( -- )
  sh-count @ sh-saved-count !
  sh-line-cursor @ sh-saved-cursor !
  0 sh-action-index !
  begin sh-action-index @ sh-saved-count @ u< while
    sh-line sh-action-index @ + c@
    sh-saved-line sh-action-index @ + c!
    sh-action-index @ 1+ sh-action-index !
  repeat ;

\ Restore the exact unfinished line after a pointer action completes.
: sh-restore-line ( -- )
  sh-saved-count @ sh-count !
  sh-saved-cursor @ sh-line-cursor !
  0 sh-action-index !
  begin sh-action-index @ sh-saved-count @ u< while
    sh-saved-line sh-action-index @ + c@
    sh-line sh-action-index @ + c!
    sh-action-index @ 1+ sh-action-index !
  repeat ;

\ Fetch the action's selected bytes while draining every complete reply.
: sh-read-selection ( -- flag )
  text-selection
  text-reply-status TEXT_OK = if
    text-reply-count dup sh-action-count !
    SH_LINE_BYTES 1+ u<
    sh-action-count @ sh-action-event @ ui-event-length = and
    sh-action-valid !
    0 sh-action-index !
    begin sh-action-index @ sh-action-count @ u< while
      sh-action-index @ text-selection-byte
      sh-action-valid @ if
        sh-line sh-action-index @ + c!
      else
        drop
      then
      sh-action-index @ 1+ sh-action-index !
    repeat
    sh-action-count @ sh-count !
    sh-action-valid @
  else
    0
  then ;

\ Restore and redraw an interrupted prompt after a mouse action.
: sh-resume-prompt ( -- )
  sh-restore-line
  sh-prompt
  sh-editor-active @ if sh-line sh-count @ type else 0 drop then ;

\ Execute selected text as one ordinary shell command.
: sh-execute-selection ( -- )
  sh-save-line
  sh-read-selection if
    sh-count @ if
      claim cr ." [execute] " sh-line sh-count @ type cr
      sh-dispatch
      sh-resume-prompt release
    else
      sh-restore-line
    then
  else
    sh-restore-line
  then ;

\ Open a selected file or list a selected directory in the unified namespace.
: sh-look-selection ( -- )
  sh-save-line
  sh-read-selection if
    sh-count @ if
      claim cr ." [look] " sh-line sh-count @ type cr
      sh-line sh-count @ sh-resolve-path if
        sh-files-path fs-path-stat
        sh-files-status !
        sh-files-count !
        sh-files-status @ FS_OK = if
          sh-files-count @ FS_DIRECTORY = if
            sh-files-path fs-path-list sh-files-stream-response
          else
            sh-files-path fs-path-read sh-files-stream-response
          then
        else
          sh-files-status @ sh-files-error
        then
      else
        sh-files-path-too-long
      then
      sh-resume-prompt release
    else
      sh-restore-line
    then
  else
    sh-restore-line
  then ;

\ Dispatch one structured selection, execute, or look event from the console.
: sh-handle-ui-action ( event -- )
  dup pane-event-id dup sh-pane-id ! pane-output-on pane-output-contained
  0 sh-line-console-width !
  dup sh-action-event !
  ui-event-action UI_SELECT = if
    0 sh-action-valid !
  else
    sh-action-event @ ui-event-action UI_EXECUTE = if
      sh-execute-selection
    else
      sh-action-event @ ui-event-action UI_LOOK = if
        sh-look-selection
      else
        0 sh-action-valid !
      then
    then
  then ;

variable sh-ui-record

\ Refuse a damaged line until a fresh submit or cancellation boundary arrives.
: sh-input-resynchronize ( buffer -- )
  dup sh-input-cancel-event? if
    drop -1
  else
    dup input-event-kind INPUT_ACTION = if
      0 input-event-value INPUT_SUBMIT =
    else sh-input-key-action INPUT_SUBMIT = then
  then if
    0 sh-input-desynchronized ! sh-handle-cancel-action
  else 0 drop then ;

\ Missing records invalidate the unfinished line rather than its saved file.
: sh-input-lost ( -- )
  sh-line-reset -1 sh-input-desynchronized !
  sh-line-console-note-loss
  ['] sh-input-recovery-prompt sh-line-console-try-redraw ;

\ Only native USB drafts belong to the old connection.
: sh-input-reset-cdc-drafts ( -- )
  sh-input-lane @ sh-line-context-index @
  0 begin dup SCREEN_MAX u< while
    SH_INPUT_CDC_LANE over sh-input-select-context
    sh-line-reset 0 sh-input-desynchronized ! 0 sh-line-console-notices !
    1+
  repeat drop
  sh-line-context-index ! sh-input-lane ! ;

: sh-input-cdc-current? ( buffer -- flag )
  dup sh-input-record-lane SH_INPUT_CDC_LANE <> if drop -1 exit else 0 drop then
  input-event-device dup sh-input-cdc-device @ -
  dup 0= if 2drop -1 else
    0x80000000 u< sh-input-cdc-device @ 0= or if
      sh-input-cdc-device ! sh-input-reset-cdc-drafts -1
    else drop 0 then
  then ;

\ Select the command draft for this source before editing, submitting, or recovering it.
: sh-input-select-line ( buffer -- )
  SHELL_INPUT_CONTEXTS 1 = if drop exit else 0 drop then
  dup input-event-kind
  dup INPUT_TEXT = over INPUT_KEY = or over INPUT_ACTION = or swap INPUT_LOST = or if
    sh-input-record-lane dup sh-input-lane @ <> if
      sh-screen-active @ sh-input-select-context
      -1 sh-line-console-pending !
    else drop then
    shf-active @ sh-line-forth-mode @ <> if
      shf-active @ sh-line-forth-mode !
      sh-count @ if
        sh-line-reset -1 sh-input-desynchronized !
        SH_LINE_NOTICE_MODE sh-line-console-notices !
        ['] sh-input-recovery-prompt sh-line-console-try-redraw
      else 0 drop then
    else 0 drop then
  else drop then ;

\ Interpret a derived UI record only after checking its bounded text coordinates.
create sh-rogue-rpc-reply-raw 76 allot
: sh-rogue-rpc-reply ( -- addr ) sh-rogue-rpc-reply-raw 3 + 3 invert and ;

: sh-rogue-rpc-wait ( corr -- status active )
  begin
    dup sh-rogue-rpc-reply RPC_BODY_CELLS rpc-receive
    dup RPC_EMPTY = while 2drop yield
  repeat
  RPC_OK = if 2drop sh-rogue-rpc-reply @ sh-rogue-rpc-reply 4 + @
  else 2drop 4 0 then ;

: sh-rogue-forward-return? ( buffer -- forwarded )
  28 4 sh-rogue-rpc-reply 0 rpc-request
  RPC_OK = if
    sh-rogue-rpc-wait nip if
      28 2 rot dup input-event-cells rpc-request
      RPC_OK = if sh-rogue-rpc-wait 2drop -1 else drop 0 then
    else drop 0 then
  else 2drop 0 then ;

: sh-browser-program-input? ( buffer -- handled )
  sh-browser-program @ if
    dup input-workspace-return? if
      dup sh-rogue-forward-return? if drop -1 exit else 0 drop then
      drop sh-fg-handle @ rogue-program-handle !
      rogue-program-end? if
        0 sh-fg-handle ! 0 sh-browser-program ! claim cr sh-prompt release
      else claim ." Could not reclaim program; Ctrl-G retries" cr release then
    else drop then
    -1
  else drop 0 then ;

\ Return to a clean shell prompt when the kernel resets all running apps.
variable sh-reset-epoch

: sh-kernel-reset ( -- )
  kernel-reset-epoch@ sh-reset-epoch !
  SH_REP myrep !
  sh-ssh-abandon
  \ The kernel reset has already killed every app task; a sugar close RPC
  \ would wait on a corpse and strand the terminal. Clear the flag only.
  0 sh-sugar-active !
  0 sh-events-active !
  0 sh-fg-handle !
  0 sh-browser-program !
  0 sh-input-desynchronized !
  0 shf-active !
  0 sh-action-valid !
  0 files-view !
  sh-line-reset
  sh-editor-active @ 2 = if
    -1 sh-editor-active !
    sh-error-entry @ error-handler! text-end-view 0 error-handler!
  else 0 drop then
  0 sh-editor-active !
  sh-error-entry @ error-handler! rogue-recover dashboard-recover

  begin sh-input-event-buffer sh-input-event? while drop repeat
  claim
  cr ." [kernel] reset: apps terminated; returning to terminal" cr
  \ A terminated app can strand the pane route; rebind before redrawing.
  sh-initialize-console
  sh-prompt
  release ;

: sh-kernel-reset? ( -- )
  kernel-reset-epoch@ sh-reset-epoch @ <> if sh-kernel-reset else 0 drop then ;

: sh-handle-input-record ( buffer -- )
  dup input-kernel-reset? if drop sh-kernel-reset exit else 0 drop then
  dup sh-input-cdc-current? 0= if drop exit else 0 drop then
  dup sh-browser-program-input? if drop exit else 0 drop then
  sh-ssh-active @ if
    sh-ssh-input-event
    sh-ssh-active @ 0= if claim sh-prompt release else 0 drop then exit
  else 0 drop then
  sh-sugar-active @ if
    sh-sugar-input-event
    sh-sugar-active @ 0= if claim sh-prompt release else 0 drop then exit
  else 0 drop then
  sh-editor-active @ 2 = if
    claim sh-edit-event release
    sh-editor-active @ 0= if claim dashboard-screen-redraw sh-prompt release else 0 drop then exit
  else 0 drop then





  dup rogue-input if
    drop rogue-take-submit? if sh-submit-line else 0 drop then exit
  else 0 drop then
  sh-workspace-visible @ dup if execute else drop 0 then 0= if
    dup dashboard-input if
      drop dashboard-take-submit? if sh-submit-line else 0 drop then exit
    else 0 drop then
  else 0 drop then
  \ A tap is complete even when a partial command line needs resynchronization.
  sh-workspace-input @ dup if
    over swap execute dup if
      nip 2 = if claim sh-prompt release else 0 drop then exit
    else drop then
  else drop then
  dup sh-input-select-line
  dup input-event-kind INPUT_LOST = if
    drop sh-input-lost exit
  else 0 drop then
  sh-input-desynchronized @ if
    sh-input-resynchronize exit
  else 0 drop then
  dup input-event-kind INPUT_UI = if
    dup 1 input-event-value 512 u<
    over 2 input-event-value 512 u< and
    over 4 input-event-value PANE_MAX u< and if
      sh-ui-record !
      sh-ui-record @ 0 input-event-value sh-ui-record @ 1 input-event-value
      sh-ui-record @ 2 input-event-value ui-event-pack
      sh-ui-record @ 4 input-event-value pane-event-pack sh-handle-ui-action
    else drop then
  else sh-handle-input-event then ;

\ Keep SSH transport polling outside output claims; local prompts wait for input.
: sh-poll-ssh ( -- )
  sh-ssh-poll
  sh-ssh-active @ if
    sh-input-event-buffer sh-input-event? if
      sh-input-event-buffer sh-handle-input-record
    else
      ssh-session-state @ SSH_SESSION_CHANNEL u< if sh-input-wait else 0 drop then
    then
  else claim sh-prompt release then ;

\ A dashboard action can use the normal shell only with an empty local prompt.
: sh-browser-ready? ( -- flag )
  sh-count @ sh-editor-active @ or shf-active @ or
  sh-ssh-active @ or sh-sugar-active @ or sh-events-active @ or
  sh-input-desynchronized @ or sh-browser-program @ or
  rogue-mode @ dup ROGUE_MAP = swap ROGUE_PROGRAM = or or dashboard-visible? or

  0=
  sh-workspace-visible @ dup if execute 0= and else drop then ;

: sh-browser-run ( -- started )
  WASM_COMMAND_BASE 8 + @ sh-path-length !
  WASM_COMMAND_BASE 16 + sh-path sh-path-length @ move
  claim
  s" Ctrl-G returns to the shell" foreground-program-start? dup if
    rogue-program-handle @ sh-fg-handle !
    -1 sh-browser-program !
  else sh-prompt then release ;

: sh-browser-command ( -- )
  WASM_COMMAND_BASE 8 + @ sh-count !
  WASM_COMMAND_BASE 16 + sh-line sh-count @ move
  sh-line-end
  WASM_COMMAND_BASE 4 + @ BROWSER_COMMAND_SUBMIT = if
    sh-submit-line
  else claim sh-prompt release then ;

: sh-browser-acknowledge ( state -- )
  WASM_COMMAND_BASE !
  begin WASM_COMMAND_BASE @ while yield repeat ;

: sh-browser-operate ( -- )
  WASM_COMMAND_BASE 4 + @ BROWSER_COMMAND_RUN = if
    sh-browser-run if BROWSER_COMMAND_ACCEPTED else BROWSER_COMMAND_FAILED then
    sh-browser-acknowledge
  else
    \ Acknowledge before a shell power command can reset the worker.
    BROWSER_COMMAND_ACCEPTED sh-browser-acknowledge sh-browser-command
  then ;

: sh-browser-request? ( -- handled )
  WASM_COMMAND_BASE if
    BROWSER_COMMAND_PORT ?recv if
      drop WASM_COMMAND_BASE @ BROWSER_COMMAND_PENDING <> if -1 exit else 0 drop then
      sh-browser-ready? if
        sh-browser-operate
      else BROWSER_COMMAND_REJECTED sh-browser-acknowledge then


      -1
    else 0 then
  else 0 then ;

: sh-browser-input-wait ( delay -- )
  WASM_COMMAND_BASE if
    sh-browser-ready? if BROWSER_COMMAND_READY WASM_COMMAND_BASE ! else 0 drop then
    sh-power-input-wait-for
    WASM_COMMAND_BASE @ BROWSER_COMMAND_READY = if 0 WASM_COMMAND_BASE ! else 0 drop then
  else sh-power-input-wait-for then ;

\ Wake for input immediately or for the pending prompt at its next redraw.
: sh-idle-input ( -- )
  sh-browser-request? if exit else 0 drop then
  sh-line-console-pending @ if
    sh-line-console-delay dup if sh-browser-input-wait
    else drop ['] sh-input-recovery-prompt sh-line-console-try-redraw then
  else
    sh-browser-program @ if 10 else 0 then sh-browser-input-wait
  then ;

\ Consume focused records; device data and derived UI share one ordered stream.
: sh-poll-input ( -- )
  sh-browser-program @ if
    sh-fg-handle @ if
      sh-fg-handle @ task-poll
      RPC_OK = if
        TASK_LIFECYCLE_RUNNING <> if
          sh-fg-handle @ rogue-program-handle !
          rogue-program-end? drop
          0 sh-fg-handle ! 0 sh-browser-program !
          claim cr sh-prompt release
          exit
        else 0 drop then
      else drop then
    else 0 drop then
  else 0 drop then
  sh-ssh-cleanup 0= if
    1 ssh-session-error ! sh-ssh-error claim sh-prompt release
  else 0 drop then
  sh-screen-poll? if
    sh-ssh-active @ if sh-ssh-disconnect else 0 drop then
    0 sh-action-valid ! claim rogue-screen-redraw dashboard-screen-redraw

    sh-prompt release
  else sh-ssh-active @ if
    sh-poll-ssh
  else sh-events-active @ if
    sh-events-poll
    sh-events-active @ 0= if claim sh-prompt release else 0 drop then
  else
    sh-input-event-buffer sh-input-event? if
      sh-input-event-buffer sh-handle-input-record
    else
      sh-idle-input
    then
  then then then ;

\ Publish the serial-only input-ready marker without starting another pane flush.
: sh-serial-ready-line ( address length -- )
  10 CONSOLE send
  begin dup while
    over c@ CONSOLE send
    swap 1+ swap 1-
  repeat
  2drop
  10 CONSOLE send ;

: sh-serial-ready ( -- )
  kernel-output-claim
  s" [muk] shell input ready" sh-serial-ready-line
  47 CONSOLE send 36 CONSOLE send 32 CONSOLE send
  kernel-output-release drop ;

\ Each input operation shares one task recovery boundary, including commands.
: sh-main-loop ( -- )
  begin
    driver-power-step
    driver-power-running? if
      sh-error-entry @ error-handler!
      sh-kernel-reset?
      sh-poll-input
      sh-kernel-reset?
    else EVENT_RECV KEYS driver-power-wait sh-kernel-reset? then
  again ;

\ IPC unwinds to this entry with empty stacks and the private arena preserved.
\ Recovery stays disarmed while reporting, so a broken console cannot recurse.
: sh-recover ( -- )
  SH_REP myrep !
  sh-ssh-abandon
  sh-sugar-abandon
  0 sh-events-active !
  sh-line-reset
  sh-editor-active @ 2 = if
    \ Downgrade before cleanup so a dead console cannot trap recovery in a loop.
    -1 sh-editor-active !
    sh-error-entry @ error-handler! text-end-view 0 error-handler!
  else 0 drop then
  sh-error-entry @ error-handler! rogue-recover dashboard-recover

  0 error-handler!
  claim
  sh-command-length @ if sh-type-command else ." shell" then
  .": error: "
  error-code ERROR_SERVICE_ABSENT = if ." service unavailable"
  else error-code ERROR_SERVICE_DEAD = if ." service died"
  else error-code ERROR_CHANNEL_FAILED = if ." service channel failed; reboot required"
  else ." IPC operation failed" then then then
  ." ; port " error-port udigits
  ." ; owner " error-peer udigits cr
  sh-input-desynchronized @ if
    ." input line discarded; press Enter or Ctrl-C to resume" cr
  else sh-prompt then
  release
  sh-main-loop ;

: sh-rogue-boot ( -- )
  ROGUE_BOOT sh-console-valid @ and if
    claim rogue-open release
    rogue-active? if
      sh-screen-mark-initialized
      sh-line-reset
      sh-main-loop
    else 0 drop then
  else 0 drop then ;

: sh-dashboard-boot ( -- )
  DASHBOARD_BOOT 0 <> sh-console-valid @ and if
    claim DASHBOARD_BOOT 2 = if manager-open else dashboard-open then release
    dashboard-visible? if
      sh-screen-mark-initialized
      sh-line-reset
      sh-main-loop
    else 0 drop then
  else 0 drop then ;













\ Initialize user services and run the shell's permanent key-processing loop.
: sh-task ( -- )
  kernel-reset-epoch@ sh-reset-epoch !
  -1 sh-ble-shell-input !
  ['] sh-restore-console sh-power-rebuild !
  ['] sh-recover sh-error-entry !
  sh-error-entry @ error-handler!
  SH_REP myrep !
  sh-initialize-current-directory
  sh-task-tracking-initialize
  sh-screen-initialize-contexts
  sh-initialize-console
  wait-timer
  sh-check-root
  sh-dashboard-boot

  claim
  ." muk shell ready; type help for commands" cr
  sh-root-valid @ if
    ." filesystem mounted at /" cr
  else
    ." warning: root filesystem is unavailable" cr
  then
  sh-console-valid @ if
    sh-prompt
  else
    ." warning: graphical console is unavailable" cr sh-prompt
  then
  sh-screen-mark-initialized
  sh-line-reset
  release
  WASM_COMMAND_BASE if BROWSER_COMMAND_READY WASM_COMMAND_BASE ! else 0 drop then
  sh-serial-ready
  sh-main-loop ;

: sh-tablet-ls ( -- )
  sh-files-path file-journal-capture
  dup FS_OK = if
    drop 0 begin dup file-result-count @ u< while
      dup file-result-row if
        sh-files-count ! type sh-files-count @ FS_TYPE_DIRECTORY = if 47 emit else 0 drop then cr
      else 0 drop then
      1+
    repeat drop
  else sh-files-error then ;

: sh-tablet-command? ( -- handled )
  s" files" sh-command? if files-enter -1 exit else 0 drop then
  s" journal" sh-command? if
    files-enter files-view @ if files-journal files-render else 0 drop then -1
  else 0 then ;

: sh-tablet-input ( buffer -- disposition )
  files-view @ if
    dup input-event-kind INPUT_LOST = if
      drop sh-line-reset 0 sh-input-desynchronized ! 1 exit
    else 0 drop then
    dup input-event-kind INPUT_TAP = if
      dup 0 input-event-value swap 1 input-event-value files-tap
    else
      sh-input-cancel-event? if files-back files-view @ if files-render else 0 drop then
      else 0 drop then
    then
    files-view @ if 1 else 2 then exit
  else 0 drop then
  dup input-event-kind INPUT_ACTION = if
    0 input-event-value
    dup INPUT_FILES = if drop 0 sh-input-desynchronized ! files-enter 1 else
      INPUT_SUGAR = if 0 sh-input-desynchronized ! sh-sugar-launch
        sh-sugar-active @ if 1 else 2 then
      else 0 then
    then
  else drop 0 then ;

: sh-tablet-visible? ( -- flag ) files-view @ 0 <> ;

: sh-tablet-task ( -- )
  ['] sh-tablet-command? sh-workspace-command !
  ['] sh-tablet-input sh-workspace-input !
  ['] sh-tablet-visible? sh-workspace-visible !
  sh-task ;
