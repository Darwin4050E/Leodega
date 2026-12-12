<?php

namespace App\Http\Controllers;

use App\Enums\OrganizationRole;
use App\Http\Requests\CancellationPreviewRequest;
use App\Http\Requests\CancelReservationAsTenantRequest;
use App\Http\Requests\CancelReservationRequest;
use App\Http\Requests\StoreReservationRequest;
use App\Models\Landlords;
use App\Models\Ratings;
use App\Models\Reservations;
use App\Models\StoreDisponibility;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Services\RatingsService;
use App\Services\ReservationService;
use App\Support\ActiveContext;
use App\Support\ReservationCode;
use App\Support\ReservationReceipt;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class ReservationsController extends Controller
{
    public function store(StoreReservationRequest $request, ReservationService $reservationService)
    {
        $data = $request->validated();

        $user = $request->user();
        $tenant = Tenants::where('user_id', $user->id)->firstOrFail();
        // Booking is stricter than visibility: only an `approved` room is
        // bookable, for every caller. The guard lives here, not in
        // ReservationService::create(), which stays publication-agnostic.
        $room = StoreRooms::where('publication_status', 'approved')
            ->findOrFail($data['store_room_id']);

        // HUE-05 OR-1/OR-2: the active organization comes ONLY from the
        // `org.context`-resolved header; a body `organization_id` (if any)
        // is part of $data but is never read here, so it has no effect.
        $organization = ActiveContext::fromRequest($request)->organization;

        $reservation = $reservationService->create($tenant, $room, $data, auth()->id(), $organization);
        $reservation->load('organization:id,name,ruc');

        if ($organization === null) {
            return response()->json([
                'message' => 'Solicitud enviada',
                'reservation' => $reservation,
            ], 201);
        }

        // OR-1: an org reservation is paid from the wallet inside create(), so
        // the creator indicator and the method are known without a lookup.
        $reservation->is_creator = true;
        $reservation->payment_method = 'wallet';

        return response()->json([
            'message' => 'Reserva confirmada y pagada con el saldo de la organización',
            'reservation' => $reservation,
        ], 201);
    }

    public function landlordIndex(Request $request, ReservationService $reservationService)
    {
        $user = $request->user();
        $landlord = Landlords::where('user_id', $user->id)->firstOrFail();

        // sdd/hug02-payment-hold-expiry: trigger the lazy expiry sweep for
        // this landlord's rooms before querying, so an elapsed hold shows
        // as canceled without a separate request.
        $reservationService->expireElapsedHolds(
            Reservations::whereHas('storeRooms', fn ($q) => $q->where('landlord_id', $landlord->id))
        );

        $items = Reservations::with([
            'storeRooms:id,title,direction,city,size,room_type,landlord_id',
            'tenants.user:id,name,lastname,email,phone',
            'organization:id,name,ruc',
            'cancellationObligation',
            'payments',
        ])
            ->whereHas('storeRooms', fn ($q) => $q->where('landlord_id', $landlord->id))
            ->orderByDesc('created_at')
            ->get();

        /**
         * `confirm()` is only reachable from `PaymentService::process()`'s paid
         * branch, so `status === 'confirmed'` implies payment happened. A
         * canceled reservation is only "paid" if a cancellation obligation was
         * recorded for it (HUG-06); otherwise it was auto-blocked by a
         * competing confirmed reservation before anyone paid
         * (ReservationService::create(), 'Blocked by confirmed reservation').
         */
        $items->each(function (Reservations $item) {
            $wasPaid = $item->status === 'confirmed'
                || ($item->status === 'canceled' && $item->cancellationObligation !== null);

            $item->payment_status = $wasPaid ? 'paid' : 'pending';
            $item->has_refund_obligation = $item->cancellationObligation !== null;

            /**
             * Server-computed so the cancel control can never be offered for a
             * reservation the server would reject. The client cannot derive
             * this on its own: it would have to guess what "today" is here,
             * and a viewer whose local date lags the server's would see an
             * enabled button and get a 409.
             */
            $item->can_be_cancelled = $item->isCancellableByLandlord();

            /**
             * HUG-05 escenario 3 (comprobante de pago): the most recent
             * 'paid' Payments row for this reservation, if any. Sorted by
             * id (insertion order) rather than payment_date, which is
             * client-suppliable and not guaranteed monotonic. Null for a
             * reservation that was never actually paid (pending, or
             * auto-blocked before payment) -- the frontend uses payment_id
             * being non-null, not payment_status, to decide whether a
             * receipt exists.
             */
            $latestPaidPayment = $item->latestPaidPayment();
            $item->payment_id = $latestPaidPayment->id ?? null;
            $item->payment_method = $latestPaidPayment->payment_method ?? null;
            $item->payment_date = $latestPaidPayment->payment_date ?? null;

            $item->makeHidden(['cancellationObligation', 'payments']);
        });

        return response()->json($items);
    }

    /**
     * Publishes the gestor cancellation penalty rate so the frontend never
     * hardcodes a figure the backend does not agree with (HUG-06 informed
     * consent: the gestor must be shown the same rate the server will apply).
     */
    public function cancellationRate()
    {
        return response()->json([
            'gestor_cancellation_penalty_rate' => config('reservations.gestor_cancellation_penalty_rate'),
        ]);
    }

    /**
     * HUG-06: el landlord dueño de la bodega cancela una reserva pagada que
     * aún no ha empezado. Reemplaza el antiguo updateStatus() -- el ramal
     * "confirmed" murió (el pago es ahora el único camino a confirmed) y el
     * ramal "canceled" cambió de forma (paid+futura, motivo obligatorio,
     * obligación registrada) lo suficiente como para justificar un endpoint
     * con nombre propio.
     */
    public function cancel(CancelReservationRequest $request, Reservations $reservation, ReservationService $reservationService)
    {
        $data = $request->validated();

        $user = $request->user();
        $landlord = Landlords::where('user_id', $user->id)->firstOrFail();

        $reservation->load('storeRooms');

        Gate::authorize('cancel', [$reservation, $landlord]);

        $reservation = $reservationService->cancelByLandlord($reservation, $data['reason'], auth()->id());

        return response()->json([
            'message' => 'Reserva cancelada',
            'reservation' => $reservation,
        ]);
    }

    /**
     * Public route: visitors may read the occupied periods of an approved
     * room. The room is resolved through StoreRooms::viewableById() +
     * firstOrFail() so a missing, soft-deleted or non-visible room is a real
     * 404 (same rule as StoreRoomsController::detail()) instead of leaking
     * the date ranges of an unpublished room or of a deleted room's
     * surviving past reservations. The visibility check runs BEFORE the
     * lazy hold sweep, so a hidden room has no write side effect.
     *
     * Obs #261: unions confirmed reservations with landlord-authored
     * StoreDisponibility blocks, sorted by start_date. The response shape
     * stays byte-compatible -- a bare `[{start_date,end_date}]` array with
     * no discriminator key and no tenant/user data.
     *
     * sdd/hug02-payment-hold-expiry: also runs the lazy expiry sweep for
     * this room, then blocks active (non-expired) `pending` holds like
     * `confirmed` rows. The route has no auth middleware, so the optional
     * caller is resolved via auth('sanctum')->user() (an invalid or absent
     * token degrades to a visitor) -- NEVER $request->user() or auth()->user(),
     * whose default guard is `web` and resolves to null here. The caller's own
     * active hold is excluded when they resolve to a tenant identity. A
     * visitor, landlord or any other non-tenant caller sees every active hold
     * blocked, with no self-exclusion.
     */
    public function reservedDates($storeRoomId, ReservationService $reservationService)
    {
        $viewer = auth('sanctum')->user();

        $room = StoreRooms::viewableById($storeRoomId, $viewer)->firstOrFail();

        $reservationService->expireElapsedHolds(Reservations::where('store_room_id', $room->id));

        $confirmedRanges = Reservations::select('start_date', 'end_date')
            ->where('store_room_id', $room->id)
            ->where('status', 'confirmed')
            ->get();

        $activeHoldQuery = Reservations::select('start_date', 'end_date')
            ->where('store_room_id', $room->id)
            ->activeHold();

        $tenant = $viewer ? Tenants::where('user_id', $viewer->id)->first() : null;
        if ($tenant) {
            $activeHoldQuery->where('tenant_id', '!=', $tenant->id);
        }

        $blockRanges = StoreDisponibility::select('start_date', 'end_date')
            ->where('store_room_id', $room->id)
            ->get();

        $ranges = $confirmedRanges
            ->concat($activeHoldQuery->get())
            ->concat($blockRanges)
            ->sortBy('start_date')
            ->values();

        return response()->json($ranges);
    }

    /**
     * sdd/tenant-self-cancel: the tenant who owns a personal reservation, or an
     * admin of the reservation's organization, cancels it. Authorization runs
     * in CancelReservationAsTenantRequest (before validation), then the work
     * is delegated to the service.
     */
    public function cancelAsTenant(
        CancelReservationAsTenantRequest $request,
        Reservations $reservation,
        ReservationService $reservationService
    ) {
        $data = $request->validated();

        $reservation = $reservationService->cancelByTenant($reservation, $data['reason'] ?? null, auth()->id());

        return response()->json([
            'message' => 'Reserva cancelada',
            'reservation' => $reservation,
        ]);
    }

    /**
     * sdd/tenant-reservations-screen: mirrors landlordIndex()'s ->each()
     * idiom (ReservationsController.php:57-74). can_be_cancelled is
     * server-computed for the same reason as the landlord flag -- the
     * client cannot know what "today" is on the server. photo_url applies
     * the same asset() transform as StoreRoomDetailResource::toArray()
     * (StoreRoomDetailResource.php:53) so the card never receives a bare
     * storage-relative path.
     */
    /**
     * sdd/tenant-reservations-screen: read-only refund preview, fetched by
     * the cancel modal on open. Reuses cancelAsTenant()'s exact
     * authorization (ReservationsPolicy::cancelAsTenant, applied by the
     * request) and delegates the eligibility check and money math to
     * ReservationService::previewRefund(), which shares its private
     * computeRefund() with cancelByTenant() -- the two call sites can
     * never disagree (design decision #1).
     */
    public function cancellationPreview(CancellationPreviewRequest $request, Reservations $reservation, ReservationService $reservationService)
    {
        return response()->json(array_merge(
            ['can_be_cancelled' => true],
            $reservationService->previewBreakdown($reservation),
        ));
    }

    /**
     * HUE-05 OR-6/OR-7/OR-9 (D15): branches on the caller's active context
     * (ActiveContext::fromRequest, resolved by `org.context` on this exact
     * route). Personal: only the caller's own non-org rows
     * (`tenant_id = me AND organization_id IS NULL`). Org: every member's
     * row for that org (`organization_id = org.id`, any tenant_id) -- the
     * lazy expiry sweep runs over the SAME scope as the listing query so an
     * org-context view also expires org rows, not just the caller's own.
     *
     * `is_creator`/`creator_name` are only meaningful in org context (a
     * personal row is trivially the caller's own); non-creators get
     * `can_be_cancelled = false` and `receipt = null` -- server-authoritative
     * (D6/D13), the web's own hiding is defense in depth, never the only gate.
     */
    public function tenantIndex(Request $request, ReservationService $reservationService)
    {
        $user = $request->user();
        $tenant = Tenants::where('user_id', $user->id)->firstOrFail();
        $context = ActiveContext::fromRequest($request);
        $organization = $context->organization;
        $isAdmin = $context->role === OrganizationRole::ADMIN;

        $scope = $organization
            ? Reservations::where('organization_id', $organization->id)
            : Reservations::where('tenant_id', $tenant->id)->whereNull('organization_id');

        // sdd/hug02-payment-hold-expiry: trigger the lazy expiry sweep over
        // the exact same scope as the listing query below.
        $reservationService->expireElapsedHolds(clone $scope);

        $query = $scope->with([
            'storeRooms:id,title,direction,city,size,room_type,landlord_id',
            'storeRooms.storePhotos',
            'storeRooms.landlord.user:id,name,lastname',
            'payments',
        ]);

        if ($organization) {
            $query->with('tenants.user:id,name,lastname');
        }

        $items = $query->orderBy('start_date')->get();

        // HUC-09: the review each reservation already has, in one query.
        $reviews = Ratings::whereIn('reservation_id', $items->pluck('id'))
            ->get(['id', 'reservation_id', 'stars', 'comment', 'created_at'])
            ->keyBy('reservation_id');

        $items->each(function (Reservations $item) use ($tenant, $organization, $isAdmin, $reviews) {
            $isCreator = $item->tenant_id === $tenant->id;

            // HUC-09 S2/S3: only the tenant who booked a finished reservation
            // rates it, once; afterwards they see their review read-only.
            $review = $reviews->get($item->id);
            $item->setAttribute('review', $review && $isCreator ? [
                'id' => $review->id,
                'stars' => (int) $review->stars,
                'comment' => $review->comment,
                'created_at' => $review->created_at?->toIso8601String(),
            ] : null);
            $item->setAttribute('can_review', $isCreator && $review === null && RatingsService::isFinished($item));
            // HUC-07 S3: the card explains why a running rental has no cancel.
            $item->setAttribute('in_progress', $item->isInProgress());
            $eligible = $item->isCancellableByTenant();
            $item->can_be_cancelled = $organization ? $isAdmin && $eligible : $isCreator && $eligible;
            $item->cancel_requires_admin = $organization && ! $isAdmin && $eligible;
            $item->receipt = $isCreator ? ReservationReceipt::build($item) : null;

            if ($organization) {
                $item->is_creator = $isCreator;
                $creatorUser = $item->tenants?->user;
                $item->creator_name = $creatorUser ? trim($creatorUser->name.' '.$creatorUser->lastname) : null;
                $item->makeHidden('tenants');
            }

            $firstPhoto = $item->storeRooms?->storePhotos->first();
            $item->photo_url = $firstPhoto ? asset('storage/'.$firstPhoto->photo_url) : null;
            $item->makeHidden('payments');
            $item->storeRooms?->makeHidden(['storePhotos', 'landlord']);
        });

        return response()->json($items);
    }

    /**
     * sdd/huc05-payment-receipt: owner-scoped PDF of the payment receipt.
     * Authorization runs before the state check so a non-owner never learns
     * the reservation's status; an owner without a receipt gets a 404.
     */
    public function receipt(Reservations $reservation)
    {
        Gate::authorize('viewReceipt', $reservation);

        $receipt = ReservationReceipt::build($reservation);

        abort_if($receipt === null, 404, 'No existe un comprobante para esta reserva.');

        return Pdf::loadView('pdf.reservation-receipt', ['receipt' => $receipt])
            ->setPaper('a4')
            ->setOption('isRemoteEnabled', false)
            ->download('comprobante-'.ReservationCode::format($reservation->id).'.pdf');
    }
}
