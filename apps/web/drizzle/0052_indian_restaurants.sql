-- ADR 0067: Indian restaurants for Colombo, Kandy and Nuwara Eliya, taken from public travel and review listings (not from the office), for Head Office to check.
-- Added only where the destination exists and only once, so a fresh test database still migrates and a second run adds nothing.
INSERT INTO masterdata.restaurant (destination_id, name, category, active, source)
SELECT d.id, v.name, 'Indian', true, 'MANUAL'
FROM (VALUES
  ('Colombo', 'Indian Summer'),
  ('Colombo', 'Shanmugas'),
  ('Colombo', 'The Mango Tree'),
  ('Kandy', 'Nagalingam''s Bhavan'),
  ('Kandy', 'Sri Krishna Dosai'),
  ('Kandy', 'Vishnu Vihar Vegetarian Hotel'),
  ('Nuwara Eliya', 'Grand Indian'),
  ('Nuwara Eliya', 'Indian Summer')
) AS v(destination, name)
JOIN masterdata.destination d ON d.name = v.destination
WHERE NOT EXISTS (SELECT 1 FROM masterdata.restaurant r WHERE r.destination_id = d.id AND r.name = v.name);
--> statement-breakpoint
-- What the listings say about the food: the pure vegetarian places are Veg (Nagalingam's Bhavan avoids onion and garlic, so it is also Jain Veg), and Indian Summer serves
-- both vegetarian and non-vegetarian food. The others are left open until the office knows.
INSERT INTO masterdata.restaurant_dietary (restaurant_id, dietary_id)
SELECT r.id, c.id
FROM (VALUES
  ('Colombo', 'Indian Summer', 'Veg'),
  ('Colombo', 'Indian Summer', 'Non-Veg'),
  ('Colombo', 'Shanmugas', 'Veg'),
  ('Kandy', 'Nagalingam''s Bhavan', 'Veg'),
  ('Kandy', 'Nagalingam''s Bhavan', 'Jain Veg'),
  ('Kandy', 'Sri Krishna Dosai', 'Veg'),
  ('Kandy', 'Vishnu Vihar Vegetarian Hotel', 'Veg'),
  ('Nuwara Eliya', 'Indian Summer', 'Veg'),
  ('Nuwara Eliya', 'Indian Summer', 'Non-Veg')
) AS v(destination, restaurant, diet)
JOIN masterdata.destination d ON d.name = v.destination
JOIN masterdata.restaurant r ON r.destination_id = d.id AND r.name = v.restaurant AND r.source = 'MANUAL'
JOIN masterdata.dietary_category c ON c.name = v.diet
ON CONFLICT DO NOTHING;
