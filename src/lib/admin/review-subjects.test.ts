import { describe, expect, it } from "vitest";
import { averageStars, groupReviewsBySubject, NO_OFFER_SUBJECT, subjectKey } from "./review-subjects";

const review = (id: number, subject: string, stars: number, extra: { pinned?: boolean; hidden?: boolean } = {}) => ({
  id,
  subject,
  stars,
  pinned: extra.pinned ?? false,
  hidden: extra.hidden ?? false,
});

describe("subjectKey", () => {
  it("ignores accents, case and punctuation", () => {
    expect(subjectKey("Álgebra Lineal")).toBe("algebra-lineal");
    expect(subjectKey("ALGEBRA  lineal")).toBe("algebra-lineal");
    expect(subjectKey("Química (B)")).toBe("quimica-b");
    expect(subjectKey("¿?")).toBe("materia");
  });
});

describe("averageStars", () => {
  it("rounds to one decimal and is null without reviews", () => {
    expect(averageStars([{ stars: 4 }, { stars: 5 }, { stars: 4 }, { stars: 4 }])).toBe(4.3);
    expect(averageStars([{ stars: 3 }])).toBe(3);
    expect(averageStars([])).toBeNull();
  });
});

describe("groupReviewsBySubject", () => {
  it("groups alphabetically (Spanish, accent-insensitive), keeping the order inside each group", () => {
    const groups = groupReviewsBySubject([
      review(1, "Química", 5),
      review(2, "Álgebra Lineal", 3),
      review(3, "Química", 4),
      review(4, "Análisis Matemático II", 2),
      review(5, "algebra lineal", 5),
    ]);
    expect(groups.map((g) => g.subject)).toEqual(["Álgebra Lineal", "Análisis Matemático II", "Química"]);
    expect(groups[0].reviews.map((r) => r.id)).toEqual([2, 5]);
    expect(groups[2].reviews.map((r) => r.id)).toEqual([1, 3]);
    expect(groups[2].average).toBe(4.5);
  });

  it("puts the courses without offering together, last", () => {
    const groups = groupReviewsBySubject([
      review(1, NO_OFFER_SUBJECT, 2),
      review(2, "Zoología", 4),
      review(3, NO_OFFER_SUBJECT, 3),
      review(4, "Cálculo", 4),
    ]);
    expect(groups.map((g) => g.key)).toEqual(["calculo", "zoologia", "sin-oferta"]);
    expect(groups[2].reviews.map((r) => r.id)).toEqual([1, 3]);
  });

  it("counts pinned (not hidden) and hidden reviews", () => {
    const [g] = groupReviewsBySubject([
      review(1, "Física", 5, { pinned: true }),
      review(2, "Física", 1, { hidden: true }),
      review(3, "Física", 4, { pinned: true, hidden: true }),
    ]);
    expect(g.pinned).toBe(1);
    expect(g.hidden).toBe(2);
  });

  it("returns nothing for no reviews", () => {
    expect(groupReviewsBySubject([])).toEqual([]);
  });
});
