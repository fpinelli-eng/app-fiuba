import { describe, expect, it } from "vitest";
import { careerCounts, careerLabel, careersByCourse, filterByCareer, parseCareer } from "./review-careers";

const CAREERS = [
  { id: "civil", name: "Ingeniería Civil" },
  { id: "industrial", name: "Ingeniería Industrial" },
  { id: "quimica", name: "Ingeniería Química" },
];

describe("careerLabel", () => {
  it("drops the degree", () => {
    expect(careerLabel("Ingeniería Industrial")).toBe("Industrial");
    expect(careerLabel("Ingeniería en Energía Eléctrica")).toBe("Energía Eléctrica");
    expect(careerLabel("Bioingeniería")).toBe("Bioingeniería");
    expect(careerLabel("Licenciatura en Análisis de Sistemas")).toBe("Sistemas");
  });
});

describe("careersByCourse", () => {
  it("groups the careers of each course in the careers' order, without repeats", () => {
    const map = careersByCourse(
      [
        { course_id: "1", career_id: "quimica" },
        { course_id: 1, career_id: "industrial" },
        { course_id: 1, career_id: "industrial" },
        { course_id: 2, career_id: "civil" },
      ],
      CAREERS,
    );
    expect(map.get(1)).toEqual(["industrial", "quimica"]);
    expect(map.get(2)).toEqual(["civil"]);
    expect(map.get(3)).toBeUndefined();
  });
});

describe("parseCareer", () => {
  it("accepts only known careers", () => {
    expect(parseCareer("industrial", CAREERS)).toBe("industrial");
    expect(parseCareer(["quimica", "civil"], CAREERS)).toBe("quimica");
    expect(parseCareer("medicina", CAREERS)).toBeNull();
    expect(parseCareer(undefined, CAREERS)).toBeNull();
  });
});

describe("filterByCareer and careerCounts", () => {
  const reviews = [
    { id: 1, careers: ["industrial", "quimica"] }, // shared subject
    { id: 2, careers: ["industrial"] },
    { id: 3, careers: [] }, // course in no plan
  ];

  it("a subject in two careers shows in both", () => {
    expect(filterByCareer(reviews, "industrial").map((r) => r.id)).toEqual([1, 2]);
    expect(filterByCareer(reviews, "quimica").map((r) => r.id)).toEqual([1]);
    expect(filterByCareer(reviews, "civil")).toEqual([]);
  });

  it("Todas shows each review once", () => {
    expect(filterByCareer(reviews, null).map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("counts a shared review for each career, once in Todas", () => {
    const { all, byCareer } = careerCounts(reviews, CAREERS);
    expect(all).toBe(3);
    expect(Object.fromEntries(byCareer)).toEqual({ civil: 0, industrial: 2, quimica: 1 });
  });
});
