-- ADR 0066: a new activity in Colombo, "Colombo Ride by Tuk-Tuk": US$ 25 per person, two guests to a tuk-tuk.
-- Added only where Colombo exists, and only once, so a fresh test database still migrates and a second run adds nothing.
INSERT INTO masterdata.attraction (destination_id, name, pricing_method, is_safari, tuk_tuk, visit_minutes, active, source)
SELECT d.id, 'Colombo Ride by Tuk-Tuk', 'PER_PERSON', false, false, 120, true, 'MANUAL'
FROM masterdata.destination d
WHERE d.name = 'Colombo'
  AND NOT EXISTS (SELECT 1 FROM masterdata.attraction a WHERE a.name = 'Colombo Ride by Tuk-Tuk');
--> statement-breakpoint
-- The price has no nationality class (it is the same for everyone), so it applies to every guest, and it has no guide entry fee.
INSERT INTO masterdata.rate (family, subject_id, kind, fee_class, amount, currency, effective_from, source, created_by)
SELECT 'ATTRACTION', a.id, 'PER_PERSON', NULL, 25.00, 'USD', '2026-01-01', 'MANUAL', 'system'
FROM masterdata.attraction a
WHERE a.name = 'Colombo Ride by Tuk-Tuk'
  AND NOT EXISTS (SELECT 1 FROM masterdata.rate r WHERE r.family = 'ATTRACTION' AND r.subject_id = a.id AND r.kind = 'PER_PERSON');
