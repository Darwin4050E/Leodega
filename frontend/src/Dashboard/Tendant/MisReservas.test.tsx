import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

const mockGetTenantReservations = vi.hoisted(() => vi.fn());
const mockUseActiveContext = vi.hoisted(() => vi.fn());
const mockNavigate = vi.hoisted(() => vi.fn());

vi.mock('../../services/reservations', () => ({
  getTenantReservations: mockGetTenantReservations,
}));

const mockOpenReservationChat = vi.hoisted(() => vi.fn());
vi.mock('../../services/reservationChat', () => ({
  openReservationChat: mockOpenReservationChat,
}));

const PERSONAL_CONTEXT = { context: { kind: 'personal' } };

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

// Own test file covers the review modal; here it only has to open and close.
vi.mock('./DejarResenaModal', () => ({
  default: ({
    reservation,
    onClose,
    onReviewed,
  }: {
    reservation: { id: number };
    onClose: () => void;
    onReviewed: () => void;
  }) => (
    <div data-testid="review-modal">
      <span>{`review-for-${reservation.id}`}</span>
      <button onClick={onClose}>close-review</button>
      <button onClick={onReviewed}>reviewed</button>
    </div>
  ),
}));

vi.mock('../../context/useActiveContext', () => ({
  useActiveContext: mockUseActiveContext,
}));

vi.mock('../../Components/HeaderTendant', () => ({
  default: () => <div data-testid="header-tendant" />,
}));

// The cancel modal is exercised in its own dedicated test file (Commit 4);
// here it is stubbed so MisReservas' own responsibilities (fetch, tabs,
// empty/loading/error states) stay isolated.
vi.mock('./CancelarReservaTenantModal', () => ({
  default: ({
    onClose,
    onCancelled,
    onNeedsRefresh,
  }: {
    onClose: () => void;
    onCancelled: (refund: string) => void;
    onNeedsRefresh: () => void;
  }) => (
    <div data-testid="cancel-modal">
      <button onClick={onClose}>close-modal</button>
      <button onClick={() => onCancelled('50.00')}>cancelled-50</button>
      <button onClick={() => onCancelled('0.00')}>cancelled-0</button>
      <button onClick={onNeedsRefresh}>needs-refresh</button>
    </div>
  ),
}));

// The receipt modal has its own test file; stubbed here like the cancel modal.
vi.mock('./ComprobanteReservaModal', () => ({
  default: ({ reservation, onClose }: { reservation: { id: number }; onClose: () => void }) => (
    <div data-testid="receipt-modal">
      <span>{`receipt-for-${reservation.id}`}</span>
      <button onClick={onClose}>close-receipt</button>
    </div>
  ),
}));

import MisReservas from './MisReservas';

mockUseActiveContext.mockReturnValue(PERSONAL_CONTEXT);

// Far-future end date keeps 'confirmed' fixtures active regardless of today's date.
const ACTIVE_END_DATE = '2999-12-31';

function reservation(overrides = {}) {
  return {
    id: 1,
    status: 'confirmed',
    start_date: '2026-07-01',
    end_date: ACTIVE_END_DATE,
    store_room_id: 3,
    total_mount: '1850.00',
    can_be_cancelled: true,
    photo_url: null,
    store_rooms: { id: 3, title: 'Galpón Logístico Centro', direction: 'Centro', city: 'Guayaquil', size: 260 },
    ...overrides,
  };
}

describe('MisReservas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a loading state while the list request is in flight', () => {
    mockGetTenantReservations.mockReturnValue(new Promise(() => {}));

    render(<MisReservas />);

    expect(screen.getByText(/Cargando/i)).toBeInTheDocument();
  });

  it('shows an error with a retry action when the list fetch fails, without rendering stale/partial data', async () => {
    mockGetTenantReservations.mockRejectedValueOnce({
      response: { data: { message: 'No se pudieron cargar las reservas.' } },
    });

    render(<MisReservas />);

    await waitFor(() => {
      expect(screen.getByText('No se pudieron cargar las reservas.')).toBeInTheDocument();
    });
    expect(screen.queryByText('Galpón Logístico Centro')).not.toBeInTheDocument();

    const retryButton = screen.getByRole('button', { name: /Reintentar/i });
    mockGetTenantReservations.mockResolvedValueOnce({ data: [reservation()] });
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(screen.getByText('Galpón Logístico Centro')).toBeInTheDocument();
    });
  });

  it('renders three tabs with count badges and filters the list', async () => {
    mockGetTenantReservations.mockResolvedValue({
      data: [
        reservation({ id: 1, status: 'confirmed', end_date: ACTIVE_END_DATE }),
        reservation({ id: 2, status: 'confirmed', end_date: '2020-01-01', can_be_cancelled: false }),
        reservation({ id: 3, status: 'canceled', can_be_cancelled: false }),
      ],
    });

    render(<MisReservas />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Activas/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Finalizadas/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Canceladas/i })).toBeInTheDocument();
    // Activas tab active by default: exactly reservation #1 shown.
    expect(screen.getAllByText('LEO-000001')).toHaveLength(1);
    expect(screen.queryByText('LEO-000002')).not.toBeInTheDocument();
    expect(screen.queryByText('LEO-000003')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Finalizadas/i }));
    expect(screen.getByText('LEO-000002')).toBeInTheDocument();
    expect(screen.queryByText('LEO-000001')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Canceladas/i }));
    expect(screen.getByText('LEO-000003')).toBeInTheDocument();
  });

  it('shows the empty-tab state when a tab has zero reservations', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [] });

    render(<MisReservas />);

    await waitFor(() => {
      expect(screen.getByText(/Aún no tienes reservas/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Explorar catálogo/i })).toBeInTheDocument();
  });

  it('opens the cancel modal when a card cancel button is clicked', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [reservation()] });

    render(<MisReservas />);

    await waitFor(() => {
      expect(screen.getByText('Galpón Logístico Centro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar reserva' }));

    expect(screen.getByTestId('cancel-modal')).toBeInTheDocument();
  });

  it('opens the receipt modal for the clicked reservation and closes it', async () => {
    const receipt = { code: 'LEO-000002', status_label: 'CONFIRMADA' };
    mockGetTenantReservations.mockResolvedValue({
      data: [
        reservation({ id: 1, can_be_cancelled: false }),
        reservation({ id: 2, can_be_cancelled: false, receipt }),
      ],
    });

    render(<MisReservas />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Ver comprobante' })).toBeInTheDocument();
    });
    expect(screen.queryByTestId('receipt-modal')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ver comprobante' }));

    expect(screen.getByTestId('receipt-modal')).toBeInTheDocument();
    expect(screen.getByText('receipt-for-2')).toBeInTheDocument();
    expect(screen.queryByTestId('cancel-modal')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'close-receipt' }));

    expect(screen.queryByTestId('receipt-modal')).not.toBeInTheDocument();
  });

  it('keeps the cancel flow working on a card that also has a receipt', async () => {
    mockGetTenantReservations.mockResolvedValue({
      data: [reservation({ receipt: { code: 'LEO-000001', status_label: 'CONFIRMADA' } })],
    });

    render(<MisReservas />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cancelar reserva' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar reserva' }));

    expect(screen.getByTestId('cancel-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('receipt-modal')).not.toBeInTheDocument();
  });
});

describe('MisReservas org cancel success (HUE-06 OR-W10)', () => {
  const orgRow = (overrides = {}) =>
    reservation({
      organization: { id: 5, name: 'Andina', ruc: '1792146739001' },
      is_creator: false,
      creator_name: 'Ana Torres',
      ...overrides,
    });

  async function openCancelModal() {
    await waitFor(() => expect(screen.getByText('Galpón Logístico Centro')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar reserva' }));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseActiveContext.mockReturnValue(PERSONAL_CONTEXT);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('OR-WS35: shows the refund toast for an org cancel with a refund', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [orgRow()] });
    render(<MisReservas />);
    await openCancelModal();

    fireEvent.click(screen.getByRole('button', { name: 'cancelled-50' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Reserva cancelada · $50.00 reembolsados a la billetera'
    );
  });

  it('OR-WS36: shows the plain toast when an org cancel refunds nothing', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [orgRow()] });
    render(<MisReservas />);
    await openCancelModal();

    fireEvent.click(screen.getByRole('button', { name: 'cancelled-0' }));

    expect(await screen.findByRole('status')).toHaveTextContent(/^Reserva cancelada$/);
  });

  it('OR-WS37: closes the modal, switches to the cancelada tab and reloads the list', async () => {
    mockGetTenantReservations.mockResolvedValueOnce({ data: [orgRow({ id: 1 })] });
    render(<MisReservas />);
    await openCancelModal();
    expect(mockGetTenantReservations).toHaveBeenCalledTimes(1);

    mockGetTenantReservations.mockResolvedValueOnce({
      data: [orgRow({ id: 1, status: 'canceled', can_be_cancelled: false, refund_amount: '50.00' })],
    });
    fireEvent.click(screen.getByRole('button', { name: 'cancelled-50' }));

    expect(screen.queryByTestId('cancel-modal')).not.toBeInTheDocument();
    await waitFor(() => expect(mockGetTenantReservations).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('LEO-000001')).toBeInTheDocument();
    expect(screen.getByText('Cancelada')).toBeInTheDocument();
  });

  it('dismisses the toast after 5000 ms', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [orgRow()] });
    render(<MisReservas />);
    await openCancelModal();

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'cancelled-50' }));
    expect(screen.getByRole('status')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4999);
    });
    expect(screen.getByRole('status')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows no toast after a personal cancel', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [reservation()] });
    render(<MisReservas />);
    await openCancelModal();

    fireEvent.click(screen.getByRole('button', { name: 'cancelled-50' }));

    expect(screen.queryByTestId('cancel-modal')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('OR-WS38: a stale refresh closes the modal and reloads without a toast', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [orgRow()] });
    render(<MisReservas />);
    await openCancelModal();

    fireEvent.click(screen.getByRole('button', { name: 'needs-refresh' }));

    expect(screen.queryByTestId('cancel-modal')).not.toBeInTheDocument();
    await waitFor(() => expect(mockGetTenantReservations).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('MisReservas refetch on active context change (OR-W4/OR-WS9/OR-WS10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseActiveContext.mockReturnValue(PERSONAL_CONTEXT);
  });

  it('OR-WS9: issues a new request and shows org rows when the context switches personal -> org1', async () => {
    mockGetTenantReservations.mockResolvedValueOnce({ data: [reservation({ id: 1 })] });
    mockUseActiveContext.mockReturnValue(PERSONAL_CONTEXT);

    const { rerender } = render(<MisReservas />);
    await waitFor(() => expect(screen.getByText('Galpón Logístico Centro')).toBeInTheDocument());
    expect(mockGetTenantReservations).toHaveBeenCalledTimes(1);

    mockGetTenantReservations.mockResolvedValueOnce({
      data: [reservation({ id: 2, is_creator: true, creator_name: 'Ana Torres' })],
    });
    mockUseActiveContext.mockReturnValue({ context: { kind: 'organization', organizationId: 1 } });
    rerender(<MisReservas />);

    await waitFor(() => expect(mockGetTenantReservations).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText('LEO-000002')).toBeInTheDocument());
    expect(screen.queryByText('LEO-000001')).not.toBeInTheDocument();
  });

  it('OR-WS10: discards a slow response from the old context that resolves after the switch', async () => {
    let resolvePersonal: (value: { data: unknown[] }) => void = () => {};
    mockGetTenantReservations.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePersonal = resolve;
      })
    );
    mockUseActiveContext.mockReturnValue(PERSONAL_CONTEXT);

    const { rerender } = render(<MisReservas />);
    await waitFor(() => expect(mockGetTenantReservations).toHaveBeenCalledTimes(1));

    mockGetTenantReservations.mockResolvedValueOnce({
      data: [reservation({ id: 2, is_creator: true, creator_name: 'Ana Torres' })],
    });
    mockUseActiveContext.mockReturnValue({ context: { kind: 'organization', organizationId: 1 } });
    rerender(<MisReservas />);

    await waitFor(() => expect(screen.getByText('LEO-000002')).toBeInTheDocument());

    // The stale personal-context response now resolves late — it must not
    // overwrite the already-rendered org list.
    resolvePersonal({ data: [reservation({ id: 1 })] });

    await waitFor(() => expect(screen.getByText('LEO-000002')).toBeInTheDocument());
    expect(screen.queryByText('LEO-000001')).not.toBeInTheDocument();
  });

  it('"Reportar un problema" opens the incident report for that reservation (HUC-08)', async () => {
    mockGetTenantReservations.mockResolvedValue({ data: [reservation({ id: 8, store_room_id: 3 })] });

    render(<MisReservas />);
    fireEvent.click(await screen.findByRole('button', { name: /Reportar un problema/ }));

    expect(mockNavigate).toHaveBeenCalledWith('/reportIncident/3?reserva=8');
  });

  it('"Dejar reseña" opens the review modal on a finished reservation and thanks the user after', async () => {
    mockGetTenantReservations.mockResolvedValue({
      data: [reservation({ id: 8, end_date: '2020-01-01' })],
    });

    render(<MisReservas />);
    fireEvent.click(await screen.findByRole('button', { name: /Finalizadas/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Dejar reseña/ }));
    expect(screen.getByText('review-for-8')).toBeInTheDocument();

    fireEvent.click(screen.getByText('reviewed'));

    expect(screen.queryByTestId('review-modal')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('¡Gracias por tu reseña!');
  });

  // HUC-09 S3: after reviewing, the list reloads and the card offers "Ver mi reseña".
  it('reloads after a review so the card shows the sent review read-only', async () => {
    mockGetTenantReservations.mockResolvedValueOnce({
      data: [reservation({ id: 8, end_date: '2020-01-01', can_review: true, review: null })],
    });
    render(<MisReservas />);
    fireEvent.click(await screen.findByRole('button', { name: /Finalizadas/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Dejar reseña/ }));

    mockGetTenantReservations.mockResolvedValueOnce({
      data: [
        reservation({
          id: 8,
          end_date: '2020-01-01',
          can_review: false,
          review: { id: 1, stars: 4, comment: 'Muy buena bodega', created_at: null },
        }),
      ],
    });
    fireEvent.click(screen.getByText('reviewed'));

    fireEvent.click(await screen.findByRole('button', { name: 'Ver mi reseña' }));
    expect(screen.getByRole('dialog', { name: 'Mi reseña' })).toHaveTextContent('Muy buena bodega');
    expect(screen.queryByRole('button', { name: /Dejar reseña/ })).not.toBeInTheDocument();
    expect(mockGetTenantReservations).toHaveBeenCalledTimes(2);
  });
});

describe('MisReservas chat with the manager (HUC-06)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseActiveContext.mockReturnValue(PERSONAL_CONTEXT);
    mockGetTenantReservations.mockResolvedValue({ data: [reservation()] });
  });

  it('opens the reservation thread and shows it in the tenant inbox', async () => {
    mockOpenReservationChat.mockResolvedValue({ data: { conversation_id: 55, chat_open: true, closed_message: null } });
    render(<MisReservas />);

    fireEvent.click(await screen.findByRole('button', { name: 'Chat con el gestor' }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/arrendatario/mensajes?conversationId=55'));
    expect(mockOpenReservationChat).toHaveBeenCalledWith(1);
  });

  it('shows the server message when the chat cannot be opened', async () => {
    mockOpenReservationChat.mockRejectedValue({
      response: { status: 403, data: { message: 'No tienes acceso al chat de esta reserva' } },
    });
    render(<MisReservas />);

    fireEvent.click(await screen.findByRole('button', { name: 'Chat con el gestor' }));

    expect(await screen.findByRole('status')).toHaveTextContent('No tienes acceso al chat de esta reserva');
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('MisReservas grouped by state (HUC-07 S1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseActiveContext.mockReturnValue(PERSONAL_CONTEXT);
  });

  it('shows the four ERS groups with their counts, and pending ones in "Pendientes"', async () => {
    mockGetTenantReservations.mockResolvedValue({
      data: [
        reservation({ id: 1 }),
        reservation({ id: 2, status: 'pending', store_rooms: { id: 4, title: 'Bodega Pendiente' } }),
        reservation({ id: 3, end_date: '2020-01-01' }),
        reservation({ id: 4, status: 'canceled' }),
      ],
    });
    render(<MisReservas />);

    const tabs = await screen.findAllByRole('button', { name: /^(Activas|Pendientes|Finalizadas|Canceladas)/ });
    expect(tabs.map((t) => t.textContent)).toEqual(['Activas1', 'Pendientes1', 'Finalizadas1', 'Canceladas1']);
    expect(screen.queryByText('Bodega Pendiente')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Pendientes/ }));

    expect(await screen.findByText('Bodega Pendiente')).toBeInTheDocument();
    expect(screen.getByText('Pendiente de pago')).toBeInTheDocument();
  });
});
