# Issue tracker

GitHub issues on `lhak1341/obsidian-pokedex`, driven with `gh`.

## Wayfinding operations

- Map: one issue labelled `wayfinder:map`. Tickets carry exactly one of `wayfinder:research|prototype|grilling|task`.
- The number given may be a ticket, not the map: read its label, and get the map from a ticket with `gh api repos/lhak1341/obsidian-pokedex/issues/<n>/parent --jq .number`.
- Child ticket: `gh api -X POST repos/lhak1341/obsidian-pokedex/issues/<map>/sub_issues -F sub_issue_id=<id>`.
- Block: `gh api -X POST repos/lhak1341/obsidian-pokedex/issues/<blocked>/dependencies/blocked_by -F issue_id=<id>`; unblock with `-X DELETE .../dependencies/blocked_by/<id>`.
- `<id>` is the issue's database id (`gh api repos/lhak1341/obsidian-pokedex/issues/<n> --jq .id`), not its number (what passing a number does is untested).
- Both POSTs return the *parent* issue, so their output cannot confirm the link: verify with a GET of `.../sub_issues` or `.../dependencies/blocked_by`.
- Frontier: open children of the map with no open `blocked_by` and no assignee. One `.../<map>/sub_issues` GET answers it: each child carries `assignees` and `issue_dependencies_summary.blocked_by`, which counts open blockers only. Claim = assign `lhak1341`.
- A resolution that constrains another open ticket is also posted there as a comment, since a session loads its own ticket, not its siblings' answers (#86's constraints on #85, #85's on #90).
- Nothing is committed or pushed by an agent here, so research findings go to `temp/research/<name>.md` (gitignored) plus a resolution comment on the ticket, not a pushed `research/` branch; prototypes stay in `temp/proto/`, linked from the ticket.
- A resolution comment records only what the user saw and approved, and a prototype's names its fidelity: what the mocks settle versus what they improvised (Team builder UI: interaction and fit settled, styling not). Anything only stated is named as still open (Card anatomy and grid claimed the tap panel's look was settled; it was not).
