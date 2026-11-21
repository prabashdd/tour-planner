# ADR 0009: Live road distances from Google, as a suggestion

Status: accepted as a prototype (2026-11-21)

## Context

Quotations are priced on the distances in master data (the old system's table plus Head Office's edits). A pair of places with no
recorded distance leaves the planner typing a number. The product owner asked for live distances from Google, with a setting to
turn them on and off.

## Decision

- **Google Routes API** (`directions/v2:computeRoutes`, driving, no traffic), asking for the distance and duration only, by place
  name ("Kandy, Sri Lanka"; "Airport" is sent as Bandaranaike International Airport). Its own key (Settings > Google services, stored encrypted per ADR 0010; `GOOGLE_ROUTES_API_KEY` is the fallback), kept apart
  from the Places key so each can be restricted, limited and rotated alone. `GOOGLE_ROUTES_BASE_URL` exists for tests.
- **A suggestion, never a source of truth.** A "Find live" button shows Google's figure beside the stored one; it is used only when
  the person presses Use, which puts it in the distance field (the wizard's drive rows, or a row of the costing sheet) where they can
  still change it. This code never writes a Google distance to master data or to a quotation. Prices keep following the agreed
  kilometres; a typed figure is the planner's own.
- **Nothing is cached.** Google's terms limit keeping its results, so every press is one billed request, and no result is held in
  memory or the database.
- **A per-person limit**: 30 lookups in ten minutes, so a stuck button cannot run up the bill.
- **Planners only** (`quotation_create_access`: Agents, and Managers in the wizard or the costing sheet).
- **A switch for Head Office**: Settings > Google services > "Live distances from Google for planners" (`system.live_distances_enabled`, on by
  default). Off, the buttons disappear and the action refuses, whatever the key. The feature is on only when the switch is on **and**
  the key is set.

## Trade-offs

- Google reads a place by its name, so a name shared by several places, or an odd one, can resolve to the wrong place. The figure
  is shown with the two names asked about; the planner decides.
- Cost per press and a billing account; set a quota and an alert on the key.
- A road distance from Google can differ from the company's agreed kilometres (route, detours). That is why it only suggests.
- If Google's terms are read as allowing results to be stored, a later step could offer "Save to master data"; until then Head
  Office adds distances by hand.
