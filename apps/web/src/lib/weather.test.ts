import { describe, expect, it } from "vitest";
import { readWeather, skyOf } from "./weather";

describe("the weather in the top bar (ADR 0070)", () => {
  it("reads Open-Meteo's answer into a rounded temperature and a picture", () => {
    expect(readWeather({ current: { temperature_2m: 30.6, weather_code: 2, is_day: 1 } })).toEqual({ tempC: 31, sky: "partly", label: "Partly cloudy" });
    expect(readWeather({ current: { temperature_2m: 26.2, weather_code: 0, is_day: 0 } })).toMatchObject({ tempC: 26, sky: "night" });
    expect(readWeather({ current: { temperature_2m: 28, weather_code: 81, is_day: 1 } })).toMatchObject({ sky: "rain", label: "Showers" });
    expect(readWeather({ current: { temperature_2m: 28, weather_code: 95, is_day: 1 } })).toMatchObject({ sky: "storm" });
  });

  it("shows nothing for an answer that is not what was expected", () => {
    expect(readWeather(null)).toBeNull();
    expect(readWeather({})).toBeNull();
    expect(readWeather({ current: { temperature_2m: "hot", weather_code: 0 } })).toBeNull();
    expect(readWeather({ current: { temperature_2m: 30 } })).toBeNull();
    expect(readWeather({ current: { temperature_2m: Number.NaN, weather_code: 0 } })).toBeNull();
  });

  it("calls a clear day sunny and a clear night a night", () => {
    expect(skyOf(0, true).sky).toBe("clear");
    expect(skyOf(1, false).sky).toBe("night");
    expect(skyOf(61, true).sky).toBe("rain");
    expect(skyOf(45, true).sky).toBe("fog");
  });
});
