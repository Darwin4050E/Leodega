<?php

use App\Http\Controllers\AccountModerationController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\CancelationsPolicesController;
use App\Http\Controllers\ConversationController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\InvitationInboxController;
use App\Http\Controllers\LandlordsController;
use App\Http\Controllers\MessageController;
use App\Http\Controllers\NotificationsController;
use App\Http\Controllers\OrganizationController;
use App\Http\Controllers\OrganizationInvitationController;
use App\Http\Controllers\OrganizationPanelController;
use App\Http\Controllers\OrganizationWalletController;
use App\Http\Controllers\PasswordResetController;
use App\Http\Controllers\PaymentsController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\RatingsController;
use App\Http\Controllers\ReportsController;
use App\Http\Controllers\ReservationChatController;
use App\Http\Controllers\ReservationsController;
use App\Http\Controllers\SecurityController;
use App\Http\Controllers\SessionController;
use App\Http\Controllers\SpendingLimitController;
use App\Http\Controllers\StoreDisponibilityController;
use App\Http\Controllers\StoreModerationController;
use App\Http\Controllers\StoreModerationQueueController;
use App\Http\Controllers\StorePermitController;
use App\Http\Controllers\StorePhotoController;
use App\Http\Controllers\StorePricesController;
use App\Http\Controllers\StoreRoomInquiryController;
use App\Http\Controllers\StoreRoomsController;
use App\Http\Controllers\UserController;
use Illuminate\Support\Facades\Route;

Route::post('/login', [AuthController::class, 'login']);
Route::post('/register', [AuthController::class, 'register']);

Route::post('/forgot-password', [PasswordResetController::class, 'sendResetLink']);
Route::post('/reset-password', [PasswordResetController::class, 'resetPassword']);

Route::middleware('auth.api:sanctum')->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
});

Route::middleware('auth.api:sanctum')->group(function () {
    Route::get('/profile', [ProfileController::class, 'show']);
    Route::put('/profile', [ProfileController::class, 'update']);
});
Route::middleware('auth.api:sanctum')->put('/password', [SecurityController::class, 'changePassword']);

Route::middleware('auth.api:sanctum')->group(function () {
    Route::get('/sessions', [SessionController::class, 'index']);
    Route::delete('/sessions/{tokenId}', [SessionController::class, 'destroy']);
});

// GET queda accesible para cualquier usuario autenticado (no solo admin): lo
// consume la mensajería (Mensajes.tsx / MensajesTendant.tsx) para listar
// contactos, no solo el panel de administración.
Route::middleware('auth.api:sanctum')->group(function () {
    Route::get('/user', [UserController::class, 'index']);
    Route::get('/user/{id}', [UserController::class, 'show']);
});
// POST se mantiene público: es el mecanismo real de alta de cuenta que usa
// Decision.tsx tras el flujo de "¿cuál es tu rol?". UserController::store
// rechaza role=admin para cualquier llamador; no hay ruta HTTP que cree admins
// (los provisiona AdminUserSeeder).
Route::post('/user', [UserController::class, 'store']);
Route::middleware(['auth.api:sanctum', 'role:admin'])->group(function () {
    Route::put('/user/{id}', [UserController::class, 'update']);
    Route::delete('/user/{id}', [UserController::class, 'destroy']);
});

// HUA-03: moderación de cuentas. Endpoints semánticos con auditoría, revocación
// de tokens y notificación — separados del PUT genérico de /user/{id}.
Route::middleware(['auth.api:sanctum', 'role:admin'])->group(function () {
    Route::patch('/user/{id}/block', [AccountModerationController::class, 'block']);
    Route::patch('/user/{id}/reactivate', [AccountModerationController::class, 'reactivate']);
});

Route::get('/landlords', [LandlordsController::class, 'index']);
Route::get('/landlords/{id}', [LandlordsController::class, 'show']);
// POST/PUT/DELETE /landlords were removed on purpose: landlords rows are created
// over HTTP only by UserRegistrationService (POST /user) and ownership derives
// from landlords.user_id.
Route::get('/landlords/{id}/storeRooms', [StoreRoomsController::class, 'getByLandlord']);

// /admin was removed on purpose: it wrote the unused Admin profile model, never
// user accounts; admin accounts are provisioned by AdminUserSeeder.

// /tenants was removed on purpose: tenants rows are created over HTTP only by
// UserRegistrationService (POST /user) and ownership derives from tenants.user_id.

Route::get('/storeRooms', [StoreRoomsController::class, 'index']);
Route::get('/storeRooms/{id}', [StoreRoomsController::class, 'show']);
Route::get('/store-rooms/{id}/detail', [StoreRoomsController::class, 'detail']);
// Public read-only price preview (storeroom-detail-pricing): reused verbatim
// by ReservationPricingService::quote(), no auth required, same public
// pattern as detail() above.
Route::get('/store-rooms/{id}/quote', [StoreRoomsController::class, 'quote']);
// Public (visitors see occupied periods before logging in). Same visibility
// rule as detail(): non-approved rooms 404 unless the optional Sanctum caller
// is the owning landlord or an admin. Date ranges only, no tenant data.
Route::get('/storeRooms/{id}/reserved-dates', [ReservationsController::class, 'reservedDates']);
// El registro (POST) queda restringido a landlords autenticados (HUG-04);
// PUT/DELETE se mantienen en su propio grupo solo-auth porque PUT es el
// camino de moderación admin (StoreModerationService::moderate) y no debe
// exigir role:landlord.
Route::middleware(['auth.api:sanctum', 'role:landlord'])->group(function () {
    Route::post('/storeRooms', [StoreRoomsController::class, 'store']);
});
Route::middleware('auth.api:sanctum')->group(function () {
    Route::put('/storeRooms/{id}', [StoreRoomsController::class, 'update']);
    Route::delete('/storeRooms/{id}', [StoreRoomsController::class, 'destroy']);
    // SDD 2: explicit resubmission action for a rejected listing's owning
    // gestor (decision #172.1). Empty body — see StoreRoomsController::resubmit().
    Route::post('/storeRooms/{id}/resubmit', [StoreRoomsController::class, 'resubmit']);
});

Route::get('/storePrices', [StorePricesController::class, 'index']);
Route::get('/storePrices/{id}', [StorePricesController::class, 'show']);
// storePrices writes were removed on purpose: ownership would derive from the
// room's landlord, and price rows are created over HTTP only by StoreRoomService.

// Las fotos no estaban en la tabla original de la Fase 0.5: se detectaron sin
// protección al reescribir este archivo y se cierran aquí mismo por ser el
// mismo tipo de hueco (mutación sin autenticar sobre un recurso de un landlord).
Route::get('/store-rooms/{storeRoom}/photos', [StorePhotoController::class, 'index']);
Route::middleware('auth.api:sanctum')->group(function () {
    Route::post('/store-rooms/{storeRoom}/photos', [StorePhotoController::class, 'store']);
    Route::delete('/store-rooms/{storeRoom}/photos/{photo}', [StorePhotoController::class, 'destroy']);
    // Owner-only permit replacement (ownership enforced in the controller,
    // same as photos); the admin download lives in the role:admin group.
    Route::post('/store-rooms/{storeRoom}/permit', [StorePermitController::class, 'replace']);
});

// /favorites was removed on purpose: the generic CRUD let any caller read, forge
// or delete any user's favorites; ownership would derive from favorites.user_id.

Route::middleware('auth.api:sanctum')->group(function () {
    // index() is scoped to the authenticated landlord's own storerooms
    // (obs #263), so it needs the same guard as the write actions below.
    Route::get('/storeDisponibility', [StoreDisponibilityController::class, 'index']);
    Route::post('/storeDisponibility', [StoreDisponibilityController::class, 'store']);
    Route::put('/storeDisponibility/{id}', [StoreDisponibilityController::class, 'update']);
    Route::delete('/storeDisponibility/{id}', [StoreDisponibilityController::class, 'destroy']);
});

Route::middleware('auth.api:sanctum')->group(function () {
    // HUE-05 AC-24: per-route mount, not per-group -- a stale header must
    // never 403 the other actions in this group (landlord cancel etc.).
    Route::post('/reservations', [ReservationsController::class, 'store'])->middleware('org.context');
    Route::get('/landlord/reservations', [ReservationsController::class, 'landlordIndex']);
    Route::get('/landlord/reservations/cancellation-rate', [ReservationsController::class, 'cancellationRate']);
    Route::patch('/landlord/reservations/{reservation}/cancel', [ReservationsController::class, 'cancel']);
});

Route::middleware('auth.api:sanctum')->group(function () {
    Route::post('/payments', [PaymentsController::class, 'store']);
});

Route::middleware('auth.api:sanctum')->group(function () {
    Route::get('/ratings', [RatingsController::class, 'index']);
    Route::post('/ratings', [RatingsController::class, 'store']);
});
// /ratings/{id} was removed on purpose: any authenticated caller could read, edit
// or delete any user's rating; ownership would derive from ratings.user_id.

Route::get('/cancelations_polices', [CancelationsPolicesController::class, 'index']);
Route::get('/cancelations_polices/{id}', [CancelationsPolicesController::class, 'show']);
// POST/PUT/DELETE /cancelations_polices were removed on purpose: any caller could
// edit or delete any landlord's policy; ownership derives from landlords.user_id.

Route::middleware('auth.api:sanctum')->group(function () {
    Route::post('/reports', [ReportsController::class, 'store']);
});

// HUC-08 S2: "Mis reportes", the client's own reports. Only the author's
// report is ever returned or marked read; {id} keeps the int64-safe pattern.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['id' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::get('/tenant/reports', [ReportsController::class, 'mine']);
        Route::post('/tenant/reports/{id}/read', [ReportsController::class, 'markRead']);
    });
// El check de rol vivía como `if` manual dentro de updateStatus(); se formaliza
// aquí como middleware, igual que el resto de rutas admin-only (Fase 0.5).
// La lectura de reportes también es solo admin: incluye datos del reportante.
Route::middleware(['auth.api:sanctum', 'role:admin'])->group(function () {
    Route::patch('/reports/{report}/status', [ReportsController::class, 'updateStatus']);
    Route::get('/reports', [ReportsController::class, 'index']);
    Route::get('/reports/{id}', [ReportsController::class, 'show']);
});

// Route::resource('reports', ReportsController::class)->except('create', 'edit');

Route::middleware(['auth.api:sanctum', 'role:admin'])->group(function () {
    Route::get('/store_moderation', [StoreModerationController::class, 'index']);
    Route::get('/store_moderation/{id}', [StoreModerationController::class, 'show']);
    Route::post('/store_moderation', [StoreModerationController::class, 'store']);
    Route::put('/store_moderation/{id}', [StoreModerationController::class, 'update']);
    Route::delete('/store_moderation/{id}', [StoreModerationController::class, 'destroy']);
});

// HUC-04: pre-booking inquiries. Client-only (role:tenant), like booking.
// {id} keeps the int64-safe pattern of the organization routes.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['id' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::post('/store-rooms/{id}/inquiries', [StoreRoomInquiryController::class, 'store'])
            ->middleware('throttle:30,1');
        Route::get('/store-rooms/{id}/inquiry', [StoreRoomInquiryController::class, 'show']);
    });

// HUC-06 / HUG-03: the chat of a reservation, for the client side and the
// manager. Who may enter is decided per reservation by ReservationChatService.
Route::middleware(['auth.api:sanctum', 'role:tenant,landlord'])
    ->where(['id' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::post('/reservations/{id}/chat', [ReservationChatController::class, 'open']);
    });

Route::middleware('auth.api:sanctum')->group(function () {
    Route::get('/conversations', [ConversationController::class, 'index']);
    Route::post('/conversations', [ConversationController::class, 'store']);

    Route::get('/conversations/{conversation}/messages', [MessageController::class, 'index']);
    Route::post('/conversations/{conversation}/messages', [MessageController::class, 'store']);
    Route::post('/conversations/{conversation}/read', [MessageController::class, 'markRead']);
});

Route::middleware('auth.api:sanctum')->group(function () {

    Route::get('/notifications', [NotificationsController::class, 'index']);
    Route::post('/notifications/{notification}/read', [NotificationsController::class, 'markAsRead']);
    Route::get('/notifications-unread-count', [NotificationsController::class, 'unreadCount']);
});

Route::middleware('auth.api:sanctum')->delete('/account', [UserController::class, 'destroySelf']);

Route::middleware('auth.api:sanctum')->group(function () {
    // HUE-05 AC-24: per-route mount, same reasoning as POST /reservations
    // above -- cancel/preview/receipt below must stay reachable on a stale
    // or non-member header (the user acts on their OWN reservation there).
    Route::get('/tenant/reservations', [ReservationsController::class, 'tenantIndex'])->middleware('org.context');
    // sdd/tenant-self-cancel: the owning tenant cancels their own
    // reservation; ownership is enforced by ReservationsPolicy::cancelAsTenant.
    Route::patch('/tenant/reservations/{reservation}/cancel', [ReservationsController::class, 'cancelAsTenant']);
    // sdd/tenant-reservations-screen: read-only refund preview fetched by
    // the cancel modal on open, same ownership gate as the cancel action
    // above.
    Route::get('/tenant/reservations/{reservation}/cancellation-preview', [ReservationsController::class, 'cancellationPreview']);
    // sdd/huc05-payment-receipt: owner-scoped payment receipt PDF.
    Route::get('/tenant/reservations/{reservation}/receipt', [ReservationsController::class, 'receipt']);
});

// HUE-04: organizations are a tenant-only feature. The group also covers the
// listing (GET) so landlords and admins get the same 403 as on creation.
Route::middleware(['auth.api:sanctum', 'role:tenant'])->group(function () {
    Route::get('/organizations', [OrganizationController::class, 'index']);
    Route::post('/organizations', [OrganizationController::class, 'store']);
});

// org-wallet OW-12: the organization is addressed in the path and membership is
// checked in the controller, so `org.context` is NOT mounted here (AC-S19).
// {organization} stays a raw id (no model binding) so a non-member and a
// nonexistent organization get the same 403; the pattern keeps it inside int64.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['organization' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::get('/organizations/{organization}/wallet', [OrganizationWalletController::class, 'show']);
        Route::get('/organizations/{organization}/wallet/movements', [OrganizationWalletController::class, 'movements']);
        Route::post('/organizations/{organization}/wallet/top-ups', [OrganizationWalletController::class, 'topUp']);
    });

// member-spending-limit ML-15: same path-based shape as the wallet routes above,
// no `org.context`. {user} follows the same int64-safe pattern.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['organization' => '[1-9][0-9]{0,17}', 'user' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::get('/organizations/{organization}/spending-limits', [SpendingLimitController::class, 'index']);
        Route::put('/organizations/{organization}/spending-limits/{user}', [SpendingLimitController::class, 'update']);
    });

// hue-01 INV-2: invitations are addressed by path like the wallet and the
// spending limits above, no `org.context`.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['organization' => '[1-9][0-9]{0,17}', 'invitation' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::post('/organizations/{organization}/invitations', [OrganizationInvitationController::class, 'store'])
            ->middleware('throttle:org-invitations');
        Route::get('/organizations/{organization}/invitations', [OrganizationInvitationController::class, 'index']);
        Route::delete('/organizations/{organization}/invitations/{invitation}', [OrganizationInvitationController::class, 'destroy']);
    });

// hue-03 PAN-1: read-only organization control panel, path-addressed like the
// routes above (no `org.context`). The membership gate lives in the controller.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['organization' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::get('/organizations/{organization}/panel/summary', [OrganizationPanelController::class, 'summary']);
        Route::get('/organizations/{organization}/panel/members', [OrganizationPanelController::class, 'members']);
        Route::get('/organizations/{organization}/panel/reservations', [OrganizationPanelController::class, 'reservations']);
        Route::get('/organizations/{organization}/panel/history', [OrganizationPanelController::class, 'history']);
    });

// HUE-03 (escenario 2): the organization administrator removes a member.
// Path-addressed like the panel routes above (no `org.context`); the admin
// gate lives in the controller. {user} keeps the same int64-safe pattern.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['organization' => '[1-9][0-9]{0,17}', 'user' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::delete('/organizations/{organization}/members/{user}', [OrganizationPanelController::class, 'removeMember']);
    });

// huc-14 INV-15: the invitee side of an invitation is personal, not organization
// addressed: no `org.context`, X-Organization-Id is ignored. {invitation} stays
// a raw id (no model binding) so a foreign, a nonexistent and a malformed id
// all end in the same 404; the pattern keeps it inside int64.
Route::middleware(['auth.api:sanctum', 'role:tenant'])
    ->where(['invitation' => '[1-9][0-9]{0,17}'])
    ->group(function () {
        Route::get('/invitations', [InvitationInboxController::class, 'index']);
        Route::post('/invitations/{invitation}/accept', [InvitationInboxController::class, 'accept']);
        Route::post('/invitations/{invitation}/reject', [InvitationInboxController::class, 'reject']);
    });

Route::middleware(['auth.api:sanctum', 'role:admin'])->group(function () {
    Route::get('/store-rooms/{storeRoom}/permit/download', [StorePermitController::class, 'download']);
    Route::get('/dashboard/summary', [DashboardController::class, 'summary']);
    Route::get('/store-rooms/pending', [StoreModerationQueueController::class, 'pending']);
    Route::get('/store-rooms/{id}/moderation-detail', [StoreModerationQueueController::class, 'moderationDetail']);
    Route::get('/dashboard/activity', [DashboardController::class, 'activity']);
});
