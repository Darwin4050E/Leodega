import { Star } from "lucide-react";

import type { ReservationReview, TenantReservation } from "../../services/reservations";

interface MiResenaModalProps {
  reservation: TenantReservation;
  review: ReservationReview;
  onClose: () => void;
}

const formatDate = (iso: string | null): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric" });
};

/**
 * HUC-09 S3: the review the client already sent for this reservation,
 * read-only. A review cannot be edited and a second one cannot be added.
 */
const MiResenaModal = ({ reservation, review, onClose }: MiResenaModalProps) => {
  const title = reservation.store_rooms?.title ?? "Bodega";
  const sentOn = formatDate(review.created_at);

  return (
    <div onClick={onClose} className="fixed inset-0 z-[2200] bg-gray-900/55 flex items-center justify-center p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mi reseña"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
      >
        <div className="px-6 pt-6">
          <h4 className="text-lg font-bold text-gray-900 m-0 mb-0.5">Mi reseña</h4>
          <p className="text-xs text-gray-500 m-0">{title}</p>
        </div>
        <div className="px-6 pt-4">
          <div className="flex gap-1" role="img" aria-label={`${review.stars} de 5 estrellas`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                size={22}
                color="#FFA500"
                className={n <= review.stars ? "fill-current text-[#FFA500]" : ""}
              />
            ))}
          </div>
          <p className="text-sm text-gray-800 mt-3 mb-0 whitespace-pre-line">{review.comment}</p>
          {sentOn && <p className="text-xs text-gray-500 mt-2 mb-0">Enviada el {sentOn}</p>}
          <p className="text-xs text-gray-500 mt-3 mb-0">
            Ya calificaste esta reserva. Las reseñas no se pueden modificar.
          </p>
        </div>
        <div className="px-6 pt-4 pb-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white text-gray-700 border border-gray-300 rounded-lg text-sm font-semibold"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

export default MiResenaModal;
