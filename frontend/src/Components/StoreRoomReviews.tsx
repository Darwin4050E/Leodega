import { Star } from "lucide-react";

import type { PublicReview } from "../services/storeRooms";

interface StoreRoomReviewsProps {
  reviews: PublicReview[];
  /** Total reviews of the warehouse (the list shows only the latest ones). */
  total: number;
}

const formatDate = (iso: string | null): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
};

/**
 * HUC-09 S1: the public reviews of a warehouse on its detail page, newest
 * first. Authors are abbreviated by the backend ("Ana T.").
 */
const StoreRoomReviews = ({ reviews, total }: StoreRoomReviewsProps) => (
  <section aria-labelledby="store-reviews-title" className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
    <h3 id="store-reviews-title" className="font-semibold text-gray-900 mb-4">
      Reseñas{" "}
      {total > 0 && (
        <span className="text-gray-500 font-normal text-sm">· {total === 1 ? "1 reseña" : `${total} reseñas`}</span>
      )}
    </h3>
    {reviews.length === 0 ? (
      <p className="text-sm text-gray-500 m-0">Esta bodega aún no tiene reseñas.</p>
    ) : (
      <ul className="flex flex-col gap-4 m-0 p-0 list-none">
        {reviews.map((review) => {
          const date = formatDate(review.created_at);
          return (
            <li key={review.id} className="border-b border-gray-100 pb-4 last:border-b-0 last:pb-0">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold text-sm text-gray-900 m-0">{review.author}</p>
                {date && <p className="text-xs text-gray-500 m-0">{date}</p>}
              </div>
              <div className="flex text-[#FFA500] mt-1" role="img" aria-label={`${review.stars} de 5 estrellas`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} className={`w-4 h-4 ${n <= review.stars ? "fill-current" : ""}`} />
                ))}
              </div>
              <p className="text-sm text-gray-700 mt-2 mb-0 whitespace-pre-line">{review.comment}</p>
            </li>
          );
        })}
      </ul>
    )}
  </section>
);

export default StoreRoomReviews;
