import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockGetReport = vi.hoisted(() => vi.fn());
const mockUpdateReportStatus = vi.hoisted(() => vi.fn());
vi.mock('../services/reports', () => ({ getReport: mockGetReport, updateReportStatus: mockUpdateReportStatus }));

import SolicitudNueva from './SolicitudNueva';

const solicitud = { id: 7, nombre: 'Juan', tipo: 'Daño', fecha: '2026-01-01', estado: 'Pendiente', direccion: 'Calle 1' };

const detalle = (overrides = {}) => ({
  data: {
    report: {
      id: 7,
      case_number: 'REP-000007',
      title: 'Filtración de agua',
      description: 'Entra agua por el techo cuando llueve.',
      status: 'pending',
      created_at: '2026-12-10T10:00:00Z',
      store: { direction: 'Calle 1', title: 'Bodega Norte' },
      reservation: { id: 12, start_date: '2026-12-01 00:00:00', end_date: '2026-12-20 00:00:00', status: 'confirmed' },
      evidences: [],
      user: { name: 'Juan', email: 'juan@test.com' },
      ...overrides,
    },
  },
});

function renderIt(estado = 'Pendiente', onRevisarResponder = vi.fn()) {
  render(
    <SolicitudNueva
      solicitud={{ ...solicitud, estado } as never}
      onVolver={vi.fn()}
      onRevisarResponder={onRevisarResponder}
    />
  );
  return { onRevisarResponder };
}

describe('SolicitudNueva', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetReport.mockResolvedValue(detalle());
  });

  it('shows the actions without the internal note about the module name', async () => {
    renderIt();

    expect(await screen.findByRole('button', { name: 'Revisar y Resolver' })).toBeInTheDocument();
    expect(screen.queryByText(/Este módulo se llama/)).not.toBeInTheDocument();
  });

  // HUA-04 S1: the detail has the case number, the warehouse and the linked reservation.
  it('shows the case number, the warehouse and the linked reservation', async () => {
    renderIt();

    expect(await screen.findByRole('heading', { name: 'Reporte REP-000007' })).toBeInTheDocument();
    expect(screen.getByText('Bodega Norte')).toBeInTheDocument();
    expect(screen.getByTestId('reserva-vinculada')).toHaveTextContent('2026-12-01 a 2026-12-20');
    expect(screen.getByText('Entra agua por el techo cuando llueve.')).toBeInTheDocument();
  });

  it('says when an older report has no linked reservation', async () => {
    mockGetReport.mockResolvedValue(detalle({ reservation: null }));
    renderIt();

    expect(await screen.findByText('Sin reserva vinculada')).toBeInTheDocument();
  });

  // HUA-04 S1: a pending report moves to review.
  it('marks a pending report in review and updates its state', async () => {
    mockUpdateReportStatus.mockResolvedValue({ data: {} });
    const { onRevisarResponder } = renderIt();

    fireEvent.click(await screen.findByRole('button', { name: 'Marcar en revisión' }));

    await waitFor(() => expect(mockUpdateReportStatus).toHaveBeenCalledWith(7, { status: 'in_review' }));
    expect(await screen.findByText('En revisión', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar en revisión' })).not.toBeInTheDocument();

    // Going on to resolve carries the new state.
    fireEvent.click(screen.getByRole('button', { name: 'Revisar y Resolver' }));
    expect(onRevisarResponder).toHaveBeenCalledWith(expect.objectContaining({ estado: 'En revisión' }));
  });

  it('shows the server message when the report cannot move to review', async () => {
    mockUpdateReportStatus.mockRejectedValue({
      response: { status: 409, data: { message: 'Solo un reporte pendiente puede pasar a revisión.' } },
    });
    renderIt();

    fireEvent.click(await screen.findByRole('button', { name: 'Marcar en revisión' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo un reporte pendiente puede pasar a revisión.');
  });

  it('a report in review can be resolved but not marked again', async () => {
    renderIt('En revisión');

    expect(await screen.findByRole('button', { name: 'Revisar y Resolver' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar en revisión' })).not.toBeInTheDocument();
  });

  // HUA-04 S2: a closed report shows the answer and no more decisions.
  it.each([
    ['Completada', 'RESPUESTA ENVIADA AL CLIENTE'],
    ['Rechazada', 'RAZÓN DEL RECHAZO ENVIADA AL CLIENTE'],
  ])('a %s report shows the answer sent and no decision buttons', async (estado, heading) => {
    mockGetReport.mockResolvedValue(detalle({ status: 'resolved', admin_response: 'Reparamos el techo.' }));
    renderIt(estado);

    expect(await screen.findByText('Reparamos el techo.')).toBeInTheDocument();
    expect(screen.getByText(heading)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revisar y Resolver' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar en revisión' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver Reportes' })).toBeInTheDocument();
  });
});
