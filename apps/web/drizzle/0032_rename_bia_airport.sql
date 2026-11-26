-- The airport is named "BIA (Bandaranaike International Airport)" in the planner. Only the imported row with the old name is changed.
UPDATE masterdata.destination
SET name = 'BIA (Bandaranaike International Airport)'
WHERE name = 'Colombo Bandaranaike International Airport'
  AND NOT EXISTS (SELECT 1 FROM masterdata.destination WHERE name = 'BIA (Bandaranaike International Airport)');
