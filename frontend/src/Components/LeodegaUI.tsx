import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { getStoreRoomDetail, type StoreRoomDetail } from "../services/storeRooms";
import {
  getReservedDates,
  createReservation,
  type ReservedRange,
  type LandlordReservation,
} from "../services/reservations";
import { useAuth } from "../context/useAuth";
import { useActiveContext } from "../context/useActiveContext";
import { asApiError } from "../api/errors";
import OrganizationNotice from "./OrganizationNotice";
import WalletTopUpModal from "./WalletTopUpModal";
import { useOrganizationWallet, WALLET_STATUS } from "../hooks/useOrganizationWallet";
import { formatUSD } from "../utils/money";
import { notifyWalletChanged } from "../utils/walletEvents";
import { toDateOnlyISO, isDateBetween, formatMemberSince } from "../utils/dates";
import { parseSecurityFeatures, SECURITY_LABELS, type ParsedSecurityFeatures } from "../utils/security";
import { RESERVATION_OVERLAP_MESSAGE, upcomingOccupiedRanges } from "../utils/reservationFlow";
import DetailStatusScreen from "./DetailStatusScreen";
import RatingStars from "./RatingStars";
import StoreRoomReviews from "./StoreRoomReviews";
import { Star } from "lucide-react";
import MiniMap from "../Dashboard/Moderacion/MiniMap";
import AvailabilityCalendar from "./AvailabilityCalendar";
import PriceBreakdownPanel from "./PriceBreakdownPanel";
import BookingStepHeader, { type BookingStep } from "./BookingStepHeader";
import BookingCheckout from "./BookingCheckout";
import BookingReceipt from "./BookingReceipt";
import StoreRoomInquiry from "./StoreRoomInquiry";
import { INQUIRY_LOGIN_REASON, INQUIRY_OPEN_PARAM, inquiryThreadPath } from "../utils/inquiryCopy";

const DETAIL_STATUS = {
  LOADING: "loading",
  READY: "ready",
  NOT_FOUND: "not-found",
  ERROR: "error",
} as const;
type DetailStatus = (typeof DETAIL_STATUS)[keyof typeof DETAIL_STATUS];

export default function LeodegaUI() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const { user } = useAuth();
  const { context: activeContext, activeOrganization } = useActiveContext();

  // HUE-05 OR-W1/fail-safe: the axios interceptor sends X-Organization-Id
  // whenever an org id is stored, even while the org list is still loading
  // or errored (design risk note). Until `activeOrganization` resolves,
  // confirm stays disabled rather than risk a request whose header the UI
  // cannot yet name.
  const isOrgContext = activeContext.kind === "organization";
  const orgContextUnresolved = isOrgContext && !activeOrganization;
  const showOrganizationNotice = isOrgContext && activeOrganization !== null;

  const [data, setData] = useState<StoreRoomDetail | null>(null);
  const [status, setStatus] = useState<DetailStatus>(DETAIL_STATUS.LOADING);
  const [openReserve, setOpenReserve] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [reservedRanges, setReservedRanges] = useState<ReservedRange[]>([]);
  const [loadingRanges, setLoadingRanges] = useState(false);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>("");
  // OW-W5: set only by the insufficient-balance 422, so the recharge CTA never
  // shows for any other rejection.
  const [walletShortage, setWalletShortage] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);

  // The balance is only needed while the booking modal is open, so no request
  // is issued for a visitor who is just browsing the room.
  const wallet = useOrganizationWallet(
    openReserve && showOrganizationNotice && activeOrganization ? activeOrganization.id : null
  );
  const isOrgAdmin = activeOrganization?.role === "admin";

  // Local step machine (design decision: `useState`, no new routes — the
  // prototype's own `BookingFlow` orchestrator is itself state-driven, not
  // routed). `reservation` carries the server response forward so the
  // payment and receipt steps never re-fetch it.
  const [step, setStep] = useState<BookingStep>("detail");
  const [reservation, setReservation] = useState<LandlordReservation | null>(null);

  useEffect(() => {
    getStoreRoomDetail(id as string)
      .then((res) => {
        setData(res.data);
        setStatus(DETAIL_STATUS.READY);
      })
      .catch((e: unknown) => {
        const err = asApiError(e);
        setStatus(err.response?.status === 404 ? DETAIL_STATUS.NOT_FOUND : DETAIL_STATUS.ERROR);
      });
  }, [id]);

  useEffect(() => {
    if (!id) return;

    setLoadingRanges(true);
    setError("");

    getReservedDates(id)
      .then((res) => setReservedRanges(res.data || []))
      .catch(() => setReservedRanges([]))
      .finally(() => setLoadingRanges(false));
  }, [id]);

  const priceMonthly = useMemo(() => {
    const p = Number(data?.prices?.[0]?.price ?? 0);
    return Number.isFinite(p) ? p : 0;
  }, [data]);

  const todayISO = useMemo(() => toDateOnlyISO(new Date()), []);

  const startDisabled = useMemo(() => {
    if (!startDate) return false;
    return reservedRanges.some((r) => isDateBetween(startDate, r.start_date, r.end_date));
  }, [startDate, reservedRanges]);

  const endDisabled = useMemo(() => {
    if (!endDate) return false;
    return reservedRanges.some((r) => isDateBetween(endDate, r.start_date, r.end_date));
  }, [endDate, reservedRanges]);

  const rangeHasOverlap = useMemo(() => {
    if (!startDate || !endDate) return false;
    return reservedRanges.some((r) => startDate <= r.end_date && endDate >= r.start_date);
  }, [startDate, endDate, reservedRanges]);

  const upcomingRanges = useMemo(
    () => upcomingOccupiedRanges(reservedRanges, todayISO),
    [reservedRanges, todayISO]
  );

  const hasOverlap = startDisabled || endDisabled || rangeHasOverlap;
  // One message slot: a live overlap always wins over a stale submit error.
  const modalMessage = hasOverlap ? RESERVATION_OVERLAP_MESSAGE : error;

  // Visitors (and a session the server rejects with 401) are sent to /login
  // with the room path so a tenant can come back to it (HUC-03 S3).
  const goToLoginForReserve = () =>
    navigate("/login", { state: { from: location.pathname, reason: "reserve" } });

  const handleReservar = () => {
    if (!user) goToLoginForReserve();
    else setOpenReserve(true);
  };

  const sendReservation = async () => {
    if (!id) return;

    setError("");
    setWalletShortage(false);

    if (!startDate || !endDate) {
      setError("Selecciona fecha de inicio y fin.");
      return;
    }

    if (startDate < todayISO) {
      setError("La fecha de inicio no puede ser anterior a hoy.");
      return;
    }

    if (endDate < startDate) {
      setError("La fecha fin no puede ser menor a la fecha inicio.");
      return;
    }

    if (hasOverlap) {
      setError(RESERVATION_OVERLAP_MESSAGE);
      return;
    }

    try {
      setSending(true);

      const response = await createReservation({
        store_room_id: Number(id),
        start_date: startDate,
        end_date: endDate,
      });

      setOpenReserve(false);
      setStartDate("");
      setEndDate("");

      setReservation(response.data.reservation);
      // OW-W4: an organization reservation is created already paid from the
      // wallet, so it skips the card step; personal ones are still pending.
      if (response.data.reservation.status === "confirmed") {
        notifyWalletChanged();
        setStep("comprobante");
      } else {
        setStep("pago");
      }
    } catch (e: unknown) {
      const err = asApiError(e);
      const status = err.response?.status;

      if (status === 401) goToLoginForReserve();
      else if (status === 409) setError(RESERVATION_OVERLAP_MESSAGE);
      // ML-W3: checked before the wallet branch so a limit rejection never
      // raises the recharge CTA, whatever the role.
      else if (status === 422 && err.response?.data?.errors?.monthly_limit) {
        setError(err.response.data.errors.monthly_limit[0]);
      } else if (status === 422 && err.response?.data?.errors?.wallet) {
        setError(err.response.data.errors.wallet[0]);
        setWalletShortage(true);
      } else if (status === 422 && err.response?.data?.errors?.organization) {
        setError(err.response.data.errors.organization[0]);
      } else if (status === 422 && err.response?.data?.errors?.start_date) {
        setError("La fecha de inicio no puede ser anterior a hoy.");
      } else if (status === 422) setError("Revisa las fechas ingresadas.");
      else setError("Ocurrió un error enviando la solicitud.");
    } finally {
      setSending(false);
    }
  };

  const role = user?.role ?? null;

  // The catalog is public, so it is a safe landing for every role (a visitor
  // must never be bounced to /login just for leaving a room page).
  const goCatalog = () => navigate("/storage");

  const handleVolver = () => {
    if (role === "landlord") navigate("/arrendador/bodegas");
    else goCatalog();
  };

  if (status !== DETAIL_STATUS.READY || !data) {
    return (
      <DetailStatusScreen
        variant={status === DETAIL_STATUS.READY ? "loading" : status}
        onBack={status === DETAIL_STATUS.NOT_FOUND ? goCatalog : handleVolver}
      />
    );
  }

  const initials =
    (data.landlord?.name?.charAt(0) || "L") +
    ((data.landlord?.name?.charAt(1) || "").toUpperCase());

  const memberSince = formatMemberSince(data.landlord?.start_date);

  // Gate the price panel on OWNERSHIP, not role: a landlord browsing a
  // storeroom that belongs to a DIFFERENT landlord is a legitimate customer
  // and must still see the price. Unauthenticated visitors (user is null)
  // are the primary audience and must always see it too.
  const isOwner = Boolean(user?.id && data.landlord?.user_id === user.id);

  // HUC-04: visitors and clients ask the manager through a pre-booking
  // inquiry tied to this warehouse. A landlord browsing another landlord's
  // room (or an admin) keeps the general "Contactar" chat; the owner gets
  // neither, there is nobody to ask.
  const canInquire = role === null || role === "tenant";
  const reopenInquiry = new URLSearchParams(location.search ?? "").get(INQUIRY_OPEN_PARAM) === "1";
  const goToLoginForInquiry = () =>
    navigate("/login", {
      state: { from: `${location.pathname}?${INQUIRY_OPEN_PARAM}=1`, reason: INQUIRY_LOGIN_REASON },
    });

  // Opens the chat with this manager: Mensajes starts the conversation from
  // ?userId. A landlord browsing another landlord's room keeps the landlord
  // chat route, since the tenant route is not available to that role.
  const handleContactar = () => {
    const base = role === "landlord" ? "/arrendador/mensajes" : "/arrendatario/mensajes";
    const managerUserId = data.landlord?.user_id;
    navigate(managerUserId ? `${base}?userId=${managerUserId}` : base);
  };

  const handleExitBooking = () => setStep("detail");

  // 'pago' / 'comprobante' replace the detail page content entirely (fidelity:
  // `BookingFlow.jsx`'s own orchestrator renders a full-screen overlay for
  // these steps, not the detail screen underneath it). No second fetch —
  // `reservation` already carries `id`, `start_date`, `end_date`,
  // `total_mount`, `rent_subtotal` from `POST /reservations`.
  if (step !== "detail" && reservation) {
    return (
      <div className="w-full min-h-screen bg-[#f5f6fa] text-gray-800">
        <BookingStepHeader step={step} onClose={handleExitBooking} />
        {reservation.organization && (
          <div className="max-w-5xl mx-auto px-6 pt-6">
            <OrganizationNotice name={reservation.organization.name} />
          </div>
        )}
        {step === "pago" && (
          <div className="max-w-5xl mx-auto px-6 py-8">
            <BookingCheckout
              storeRoom={{
                image: data.photos?.[0] ?? null,
                title: data.title,
                direction: data.direction,
                city: data.city,
                ratingAvg: data.rating_avg,
                ratingCount: data.rating_count,
              }}
              reservation={reservation}
              pricePerMonth={priceMonthly}
              onPaid={() => setStep("comprobante")}
              onBack={handleExitBooking}
            />
          </div>
        )}
        {step === "comprobante" && (
          <BookingReceipt
            storeRoom={{
              image: data.photos?.[0] ?? null,
              title: data.title,
              direction: data.direction,
              city: data.city,
              size: data.size,
              gestorName: data.landlord?.name,
            }}
            reservation={reservation}
            onViewReservations={() => navigate("/arrendatario/mis-reservas")}
            onBackToCatalog={goCatalog}
          />
        )}
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-[#f5f6fa] text-gray-800">
      {/* Top bar */}
      <div className="w-full bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-500">Detalle de bodega</p>
            <h1 className="text-lg font-semibold text-gray-900">
              {data.title ?? `Bodega #${id}`}
            </h1>
            <RatingStars average={data.rating_avg} count={data.rating_count} />
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleVolver}
              className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              {role === "landlord" ? "← Volver a mis bodegas" : "← Volver al catálogo"}
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-6">
        <div className="grid grid-cols-3 gap-6">
          {/* Left */}
          <div className="col-span-2 space-y-6">
            {/* Images */}
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              {data.photos && data.photos.length > 0 ? (
                <>
                  <div className="overflow-hidden rounded-xl bg-gray-100" style={{ height: "280px" }}>
                    <img
                      src={data.photos[0]}
                      className="h-full w-full object-cover"
                      alt="Foto principal"
                    />
                  </div>
                  {data.photos.length > 1 && (
                    <div className="flex gap-2 mt-2 overflow-x-auto">
                      {data.photos.slice(1).map((img: string, i: number) => (
                        <div
                          key={i}
                          className="flex-none overflow-hidden rounded-xl bg-gray-100"
                          style={{ width: "140px", height: "100px" }}
                        >
                          <img src={img} className="h-full w-full object-cover" alt={`Foto ${i + 2}`} />
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div
                  data-testid="gallery-placeholder"
                  className="flex items-center justify-center rounded-xl bg-gray-100 text-gray-400 text-sm"
                  style={{ height: "280px" }}
                >
                  Sin fotos disponibles
                </div>
              )}
            </div>

            {/* Description */}
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-gray-900 mb-2">Sobre esta bodega</h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                {data.description}
              </p>
            </div>

            {/* Ubicación */}
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-gray-900 mb-2">Ubicación</h3>
              <p className="text-sm text-gray-600 mb-3">
                {data.direction}{data.city ? `, ${data.city}` : ""}
              </p>
              <MiniMap latitude={data.latitude} longitude={data.longitude} />
            </div>

            {/* Features */}
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-gray-900 mb-4">Características</h3>
              <div className="grid grid-cols-3 gap-3 text-sm">
                {[
                  data.size + " m²",
                  ...Object.entries(parseSecurityFeatures(data.security))
                    .filter(([, value]) => value)
                    .map(([key]) => SECURITY_LABELS[key as keyof ParsedSecurityFeatures]),
                ].map((item, i) => (
                  <div
                    key={i}
                    className="border border-gray-200 rounded-xl p-3 text-gray-700 bg-gray-50 text-center"
                  >
                    {item}
                  </div>
                ))}
              </div>
            </div>

            {/* Tu gestor — main column, matching the prototype's placement
                (BookingFlow.jsx:536, right after "Características") and its
                SINGLE horizontal row layout (BookingFlow.jsx:537-549):
                avatar, name + metadata, and the contact action all in one
                row instead of stacked. The prototype's "Verificado" badge
                and "Responde en" metric are deliberately omitted — neither
                has a real backing field (see StoreRoomDetailResource). The
                prototype's separate "Enviar email" button is also dropped:
                it called the exact same handler as "Contactar" (both just
                open the chat with the manager), so it never actually sent
                an email despite its label — collapsing to the prototype's
                single "Contactar" action removes that mismatch. */}
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-gray-900 mb-4">Tu gestor</h3>
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 bg-purple-600 text-white flex items-center justify-center rounded-full text-xl font-bold shrink-0">
                  {initials}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{data.landlord.name}</p>
                  {memberSince && (
                    <p className="text-xs text-gray-500 mt-0.5">Miembro desde {memberSince}</p>
                  )}
                  {/* HUC-09: the manager's average over all their warehouses. */}
                  <p className="flex items-center gap-1 text-xs text-gray-600 mt-0.5" data-testid="landlord-rating">
                    {(data.landlord?.rating_count ?? 0) > 0 ? (
                      <>
                        <Star className="w-3.5 h-3.5 fill-current text-[#FFA500]" aria-hidden="true" />
                        {(data.landlord?.rating_avg ?? 0).toFixed(1)} ·{" "}
                        {data.landlord?.rating_count === 1 ? "1 reseña" : `${data.landlord?.rating_count} reseñas`}
                      </>
                    ) : (
                      "Sin reseñas todavía"
                    )}
                  </p>
                </div>
                {!canInquire && !isOwner && (
                  <button onClick={handleContactar}
                    className="px-4 py-2 bg-white text-purple-700 border border-purple-600 rounded-lg text-sm font-semibold hover:bg-purple-50 shrink-0">
                    Contactar
                  </button>
                )}
              </div>
              {canInquire && id && (
                <StoreRoomInquiry
                  storeRoomId={id}
                  isAuthenticated={user !== null && user !== undefined}
                  autoOpen={reopenInquiry}
                  onRequireLogin={goToLoginForInquiry}
                  onOpenThread={(conversationId) => navigate(inquiryThreadPath(conversationId))}
                />
              )}
            </div>

            {/* Disponibilidad */}
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6">
              <h3 className="font-semibold text-gray-900 mb-4">Disponibilidad</h3>
              <AvailabilityCalendar reservedRanges={reservedRanges} loading={loadingRanges} />
            </div>

            {/* HUC-09 S1: public reviews of this warehouse. */}
            <StoreRoomReviews reviews={data.reviews ?? []} total={data.rating_count} />

          </div>

          {/* Right: reservation panel — hidden from the storeroom's own
              landlord (gated on OWNERSHIP via data.landlord.user_id, never
              on role: a landlord browsing someone ELSE's storeroom is a
              customer and must still see it). Unauthenticated visitors
              (user is null) always see it. */}
          {!isOwner && (
            <div className="col-span-1">
              <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-6 sticky top-6">
                <p className="text-purple-700 font-bold text-3xl leading-tight">
                  ${data.prices?.[0]?.price}
                  <span className="text-sm font-normal text-gray-500"> / mes</span>
                </p>
                <p className="text-gray-600 text-sm mt-2">
                  {data.size} m² • {data.room_type}
                </p>

                <div className="flex gap-2 mt-4">
                  <button
                    onClick={() => navigate(`/reportIncident/${id}`)}
                    className="px-4 py-2 rounded-lg bg-orange-500 text-white hover:bg-orange-600 text-sm flex-1"
                  >
                    Reportar
                  </button>

                  <button
                    onClick={handleReservar}
                    className="px-4 py-2 rounded-lg bg-purple-600 text-white hover:bg-purple-700 text-sm flex-1"
                  >
                    Reservar
                  </button>
                </div>

                <div className="border-t border-gray-200 mt-4 pt-4">
                  <PriceBreakdownPanel
                    roomId={id as string}
                    pricePerMonth={priceMonthly}
                    startDate={startDate}
                    endDate={endDate}
                  />
                </div>

                {data.is_available_now && (
                  <p className="text-center text-xs text-gray-400 mt-3 leading-relaxed">
                    Reserva instantánea — el pago confirma el alquiler sin aprobación del gestor.
                  </p>
                )}

                <div className="mt-5 text-xs text-gray-500 text-left w-full border-t border-gray-200 pt-4">
                  <p className="font-semibold text-gray-700 mt-3 mb-2">Disponibilidad</p>
                  {data.is_available_now ? (
                    <p>Disponible ahora</p>
                  ) : (
                    <>
                      <span className="badge inline-block px-2 py-1 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-xs font-medium">
                        Actualmente no disponible
                      </span>
                      <p className="mt-2">Aún puedes reservar fechas futuras.</p>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal reservar */}
      {openReserve && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-gray-900">Reservar bodega</h3>
                <p className="text-xs text-gray-500">Precio mensual: <span className="font-semibold">${priceMonthly}</span></p>
              </div>

              <button
                onClick={() => {
                  setOpenReserve(false);
                  setError("");
                  setWalletShortage(false);
                }}
                className="h-9 w-9 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500"
                aria-label="Cerrar"
              >
                ✕
              </button>
            </div>

            <div className="px-6 py-4">
              {showOrganizationNotice && activeOrganization && (
                <div className="mb-3">
                  <OrganizationNotice name={activeOrganization.name} />
                </div>
              )}
              {showOrganizationNotice && activeOrganization && (
                <div className="mb-3 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                  <p className="m-0 text-sm font-semibold text-gray-800">Saldo de {activeOrganization.name}</p>
                  {wallet.status === WALLET_STATUS.READY && wallet.balance !== null && (
                    <p className="m-0 text-xs text-gray-500">
                      Disponible: <span data-testid="booking-wallet-balance">{formatUSD(wallet.balance, { fixed: true })}</span>
                    </p>
                  )}
                </div>
              )}
              {loadingRanges ? (
                <div className="text-sm text-gray-500 mb-3">Cargando disponibilidad...</div>
              ) : (
                upcomingRanges.length > 0 && (
                  <div className="text-xs text-gray-500 mb-3">
                    <p className="font-semibold text-gray-700">Períodos ocupados</p>
                    <ul className="mt-1 space-y-0.5">
                      {upcomingRanges.map((r) => (
                        <li key={`${r.start_date}-${r.end_date}`}>
                          {r.start_date} al {r.end_date}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              )}

              <div className="space-y-3">
                <div>
                  <label className="text-sm text-gray-700">Fecha inicio</label>
                  <input
                    type="date"
                    min={todayISO}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className={`w-full border rounded-xl px-3 py-2 mt-1 outline-none focus:ring-2 focus:ring-purple-200 ${startDisabled ? "border-red-400" : "border-gray-300"
                      }`}
                  />
                </div>

                <div>
                  <label className="text-sm text-gray-700">Fecha fin</label>
                  <input
                    type="date"
                    min={startDate || todayISO}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className={`w-full border rounded-xl px-3 py-2 mt-1 outline-none focus:ring-2 focus:ring-purple-200 ${endDisabled || rangeHasOverlap ? "border-red-400" : "border-gray-300"
                      }`}
                  />
                </div>

                {modalMessage && <p className="text-sm text-red-600">{modalMessage}</p>}
                {walletShortage && isOrgAdmin && !hasOverlap && (
                  <button
                    onClick={() => setTopUpOpen(true)}
                    className="px-3 py-1.5 rounded-lg border border-purple-300 text-purple-700 text-sm font-semibold hover:bg-purple-50"
                  >
                    Recargar saldo
                  </button>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-200 flex gap-2 justify-end bg-gray-50">
              <button
                onClick={() => setOpenReserve(false)}
                className="px-4 py-2 rounded-xl border border-gray-300 text-gray-700 hover:bg-white"
                disabled={sending}
              >
                Cancelar
              </button>

              <button
                onClick={sendReservation}
                className="px-4 py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-60"
                disabled={sending || loadingRanges || orgContextUnresolved}
              >
                {sending ? "Enviando..." : "Confirmar reserva"}
              </button>
            </div>
          </div>
        </div>
      )}

      {topUpOpen && activeOrganization && (
        <WalletTopUpModal organizationId={activeOrganization.id} onClose={() => setTopUpOpen(false)} />
      )}
    </div>
  );
}
