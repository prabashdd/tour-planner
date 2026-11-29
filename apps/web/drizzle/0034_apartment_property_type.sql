-- "Apartment" joins the hotel categories the planner can filter by (Hotel, Villa, Apartment, Boutique Hotel, Bungalow). ADR 0045.
INSERT INTO masterdata.property_type (name) VALUES ('Apartment') ON CONFLICT (name) DO NOTHING;
