import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar } from "lucide-react";
import { useNavigate } from "react-router-dom";

import HeaderTendant from "../../Components/HeaderTendant";
import { getTenantReservations, type TenantReservation } from "../../services/reservations";
import { useActiveContext } from "../../context/useActiveContext";
import { asApiError } from "../../api/errors";
import { formatUSD } from "../../utils/money";
import { deriveTenantTab, type TenantTab } from "../../utils/reservationVigencia";
import ReservationCard from "./ReservationCard";
import CancelarReservaTenantModal from "./CancelarReservaTenantModal";
import ComprobanteReservaModal from "./ComprobanteReservaModal";
import DejarResenaModal from "./DejarResenaModal";
import MiResenaModal from "./MiResenaModal";
import { reportFormPath } from "../../utils/reportCopy";
import { openReservationChat } from "../../services/reservationChat";
import { RESERVATION_CHAT_COPY, reservationChatPath } from "../../utils/reservationChat";

const TOAST_DURATION_MS = 5000;

// HUC-07 S1: grouped by state in the ERS order.
const RES_TABS: { key: TenantTab; label: string }[] = [
  { key: "activa", label: "Activas" },
  { key: "pendiente", label: "Pendientes" },
  { key: "finalizada", label: "Finalizadas" },
  { key: "cancelada", label: "Canceladas" },
];

/**
 * Container for the tenant "Mis reservas" screen. Mirrors
 * TenantReservasPage (PrototipoLeodega-main/js/TenantReservasPage.jsx:223-311)
 * with the review/report actions on each card. Fetches the list,
 * derives three tab buckets via `deriveTenantTab`, and renders
 * `ReservationCard[]` + empty states, plus the cancel modal on card click.
 */
const MisReservas = () => {
  const navigate = useNavigate();
  const { context: activeContext } = useActiveContext();
  // HUE-05 OR-W4: refetch whenever the active context changes (personal<->org,
  // org A->B). Keyed on a string, not the context object identity, since a
  // new ActiveContextSelection object is created on every provider render.
  const contextKey =
    activeContext.kind === "organization" ? `org:${activeContext.organizationId}` : "personal";

  const [reservations, setReservations] = useState<TenantReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>("");
  const [tab, setTab] = useState<TenantTab>("activa");
  const [cancelingReservation, setCancelingReservation] = useState<TenantReservation | null>(null);
  const [receiptReservation, setReceiptReservation] = useState<TenantReservation | null>(null);
  const [reviewingReservation, setReviewingReservation] = useState<TenantReservation | null>(null);
  const [toast, setToast] = useState("");

  // OR-WS10: a response from a context the user has already switched away
  // from must never overwrite the current one. `requestId` is bumped on
  // every load() call (including the context-change effect below) and
  // compared when the promise settles.
  const latestRequestId = useRef(0);

  const load = () => {
    const requestId = ++latestRequestId.current;
    setLoading(true);
    setLoadError("");
    getTenantReservations()
      .then((res) => {
        if (requestId !== latestRequestId.current) return;
        setReservations(res.data);
      })
      .catch((error) => {
        if (requestId !== latestRequestId.current) return;
        const apiError = asApiError(error);
        setReservations([]);
        setLoadError(apiError.response?.data?.message || "No se pudieron cargar las reservas.");
      })
      .finally(() => {
        if (requestId !== latestRequestId.current) return;
        setLoading(false);
      });
  };

  useEffect(() => {
    load();
  }, [contextKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const buckets = useMemo(() => {
    const grouped: Record<TenantTab, TenantReservation[]> = {
      activa: [],
      pendiente: [],
      finalizada: [],
      cancelada: [],
    };
    reservations.forEach((r) => {
      grouped[deriveTenantTab(r)].push(r);
    });
    return grouped;
  }, [reservations]);

  const counts = {
    activa: buckets.activa.length,
    pendiente: buckets.pendiente.length,
    finalizada: buckets.finalizada.length,
    cancelada: buckets.cancelada.length,
  };

  const list = buckets[tab];
  const activeTabLabel = RES_TABS.find((t) => t.key === tab)?.label.toLowerCase() ?? "";

  const handleCancelled = (refundAmount: string) => {
    // OR-W10: only an org cancel confirms where the money went.
    if (cancelingReservation?.organization) {
      const hasRefund = Math.round(Number(refundAmount) * 100) > 0;
      setToast(
        hasRefund
          ? `Reserva cancelada · ${formatUSD(refundAmount, { fixed: true })} reembolsados a la billetera`
          : "Reserva cancelada"
      );
    }
    setCancelingReservation(null);
    setTab("cancelada");
    load();
  };

  /**
   * Design decision #4: 409 (stale eligibility) or a 404 at confirm both
   * mean "nothing was cancelled, the list is out of date" -- close the
   * modal and refetch so `can_be_cancelled`/tab placement come from fresh
   * server data. No automatic retry of the mutating call itself.
   */
  const handleNeedsRefresh = () => {
    setCancelingReservation(null);
    load();
  };

  const handleReviewed = () => {
    setReviewingReservation(null);
    setToast("¡Gracias por tu reseña!");
    // HUC-09 S3: the card switches from "Dejar reseña" to "Ver mi reseña".
    load();
  };

  // HUC-09 S3: the review already sent, read-only.
  const [viewingReview, setViewingReview] = useState<TenantReservation | null>(null);

  // HUC-08: the report form for this warehouse, already tied to this reservation.
  const handleReport = (r: TenantReservation) => navigate(reportFormPath(r.store_room_id, r.id));

  // HUC-06: opens (or creates) the reservation thread, then shows it.
  const [openingChatId, setOpeningChatId] = useState<number | null>(null);
  const handleChat = async (r: TenantReservation) => {
    if (openingChatId !== null) return;
    setOpeningChatId(r.id);
    try {
      const { data } = await openReservationChat(r.id);
      navigate(reservationChatPath("tenant", data.conversation_id));
    } catch (error: unknown) {
      setToast(asApiError(error).response?.data?.message ?? RESERVATION_CHAT_COPY.openError);
    } finally {
      setOpeningChatId(null);
    }
  };

  return (
    <>
      <HeaderTendant />
      <div className="px-8 py-7 bg-[#F5F6FA] min-h-screen">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-gray-900 m-0 mb-1">Mis reservas</h1>
          <p className="text-sm text-gray-500 m-0">
            Gestiona tus alquileres y consulta el estado de tus reservas.
          </p>
        </div>

        <div className="flex gap-1.5 mb-5 border-b border-gray-200">
          {RES_TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`relative px-1 py-2.5 mr-4.5 border-none bg-transparent text-sm flex items-center gap-2 ${
                tab === t.key ? "font-bold text-[#7551E9]" : "font-medium text-gray-500"
              }`}
            >
              {t.label}
              <span
                className={`text-[11px] font-bold min-w-[20px] h-5 rounded-full inline-flex items-center justify-center px-1.5 ${
                  tab === t.key ? "bg-[#EDE9FE] text-[#7551E9]" : "bg-gray-100 text-gray-400"
                }`}
              >
                {counts[t.key]}
              </span>
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-10 text-gray-500">Cargando reservas...</div>
        ) : loadError ? (
          <div className="text-center py-10">
            <p className="text-red-600 mb-3">{loadError}</p>
            <button
              onClick={load}
              className="px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-semibold"
            >
              Reintentar
            </button>
          </div>
        ) : list.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 px-6 py-14 text-center max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-full bg-[#F5F3FF] flex items-center justify-center mx-auto mb-4.5">
              <Calendar size={28} color="#7551E9" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 m-0 mb-2">
              Aún no tienes reservas {tab !== "activa" ? activeTabLabel : ""}
            </h3>
            <p className="text-sm text-gray-500 mb-5">
              Explora el catálogo y reserva tu bodega al instante.
            </p>
            <a
              href="/storage"
              role="button"
              className="inline-block px-6 py-2.5 bg-[#7551E9] text-white rounded-lg text-sm font-semibold no-underline"
            >
              Explorar catálogo
            </a>
          </div>
        ) : (
          <div className="flex flex-col gap-4 max-w-3xl">
            {list.map((r) => (
              <ReservationCard
                key={r.id}
                reservation={r}
                onCancelClick={setCancelingReservation}
                onReceiptClick={setReceiptReservation}
                onReviewClick={setReviewingReservation}
                onViewReviewClick={setViewingReview}
                onReportClick={handleReport}
                onChatClick={handleChat}
                chatOpening={openingChatId === r.id}
              />
            ))}
          </div>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[2300] bg-gray-900 text-white text-sm font-medium px-5 py-3 rounded-lg shadow-lg"
        >
          {toast}
        </div>
      )}

      {cancelingReservation && (
        <CancelarReservaTenantModal
          reservation={cancelingReservation}
          onClose={() => setCancelingReservation(null)}
          onCancelled={handleCancelled}
          onNeedsRefresh={handleNeedsRefresh}
        />
      )}

      {reviewingReservation && (
        <DejarResenaModal
          reservation={reviewingReservation}
          onClose={() => setReviewingReservation(null)}
          onReviewed={handleReviewed}
        />
      )}

      {viewingReview?.review && (
        <MiResenaModal
          reservation={viewingReview}
          review={viewingReview.review}
          onClose={() => setViewingReview(null)}
        />
      )}

      {receiptReservation && (
        <ComprobanteReservaModal
          reservation={receiptReservation}
          onClose={() => setReceiptReservation(null)}
        />
      )}
    </>
  );
};

export default MisReservas;
