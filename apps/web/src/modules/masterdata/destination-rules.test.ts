import { describe, expect, it } from "vitest";
import { classifyDestination } from "./destination-rules";

describe("classifyDestination", () => {
  it.each([
    "Add 100Km",
    "Add. 10 Miles",
    "Add. 50 Miles",
    "Additional 80Km",
    "Addtional 20Km",
    "Extra Mileage 16 Km",
    "Extra Mileage 40 Km",
    "Less 20 Km",
    "Less Mileage",
    "Vehicle Provided For Up To 80 Km Max",
    "Airport To Colombo Fixed",
  ])("treats %s as a mileage adjustment", (name) => expect(classifyDestination(name)).toBe("MILEAGE"));

  it.each([
    "Bentota Via Galle Road",
    "Colombo Via Hiway",
    "Kalutara Via Peradeniya",
    "Galle Hiway Exit",
    "Kandy Perahera",
    "Garage",
    "Yard",
    "White Water Rafting",
    "Tea Plantation",
    "Elephant Safari In Habarana",
    "Round Tour Restaurant",
    "Cinnamon Citadel Hotel",
    "Earls Regency Hotel",
    "Amaya Hills",
    "Ozo Colombo",
  ])("treats %s as not a place", (name) => expect(classifyDestination(name)).toBe("NOT_A_PLACE"));

  it.each(["Colombo", "Kandy", "Ella", "Adams Peak", "Additional" /* a one-word name is not a mileage entry */, "Airport", "Havelock Road", "Nuwara Eliya", "Less"])(
    "keeps %s as a place",
    (name) => expect(classifyDestination(name)).toBe("PLACE"),
  );
});
