# ADR 0057: The costing sheet is switched off for now

Status: accepted and built (2026-11-30). The product owner asked to hide the "Costing sheet" option "for now": its figures differ from the Step By Step planner's, so offering both lets a Manager see two prices for one tour.

## Decision

- **One switch, off by default:** the environment variable `COSTING_SHEET_ENABLED` (`true` turns it on). With it off:
  - the **Step by step / Costing sheet** switch on a quotation and its steps is not shown;
  - **"Start in the costing sheet"** on Plan Tour is not shown, and starting one is refused;
  - the costing sheet page and its Excel export are not found (they follow the same rule as a Manager without the permission), and a sheet cannot be edited or switched to.
- **Nothing is deleted.** The sheet's code, its tests, ADR 0007 and the permission `QUOTATION_COSTING_SHEET` stay. The tests set the variable to `true`, so the sheet is still tested. Bringing the sheet back is one environment variable, once its figures agree with the planner.
- The Manager's review of a quotation, the review costs, the driver costs and the extra distance are unchanged: they price the Step By Step plan.

## Trade-offs

- **A quotation already priced on the sheet** (`pricing_basis = SHEET`) would stay priced by the sheet with no way to open it. None exists in the local database; before go-live check there is none in UAT or production (the Plan Tour button is gone, so none can be made).
- The switch is an environment variable, not a Settings page toggle, so changing it needs a restart or deploy; that is deliberate for a temporary measure.
- The two prices still disagree underneath. This hides the difference; it does not find it.
