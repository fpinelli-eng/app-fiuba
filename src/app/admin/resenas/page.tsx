import type { Metadata } from "next";
import { APP_NAME } from "@/lib/app";
import { getCareers } from "@/lib/careers";
import { getModerationReviews } from "@/lib/admin/reviews";
import { parseCareer } from "@/lib/admin/review-careers";
import { ReviewModeration } from "./ReviewModeration";

export const metadata: Metadata = { title: `Reseñas · Administración · ${APP_NAME}` };

// El layout de /admin ya exige ser administrador. ?carrera=industrial filtra por carrera.
export default async function AdminReviewsPage({ searchParams }: PageProps<"/admin/resenas">) {
  const careers = (await getCareers()).map((c) => ({ id: c.id, name: c.name }));
  const [reviews, { carrera }] = await Promise.all([getModerationReviews(careers), searchParams]);
  return <ReviewModeration reviews={reviews} careers={careers} initialCareer={parseCareer(carrera, careers)} />;
}
