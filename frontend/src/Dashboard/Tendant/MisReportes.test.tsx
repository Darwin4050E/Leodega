import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const mockGetMyReports = vi.hoisted(() => vi.fn());
const mockMarkReportRead = vi.hoisted(() => vi.fn());

vi.mock('../../services/reports', () => ({
  getMyReports: mockGetMyReports,
  markReportRead: mockMarkReportRead,
}));

vi.mock('../../Components/HeaderTendant', () => ({
  default: () => <div data-testid="header-tendant" />,
}));

import MisReportes from './MisReportes';

const pending = {
  id: 2,
  case_number: 'REP-000002',
  created_at: '2026-12-10T15:00:00Z',
  title: 'Cerradura dañada',
  report_type: 'Seguridad',
  status: 'pending',
  store_room: { id: 3, title: 'Bodega Norte' },
  reservation_id: 8,
  admin_response: null,
  responded_at: null,
  has_new_message: false,
};

const answered = {
  ...pending,
  id: 1,
  case_number: 'REP-000001',
  title: 'Filtración de agua',
  status: 'in_review',
  admin_response: 'Enviamos a un técnico mañana.',
  responded_at: '2026-12-11T10:00:00Z',
  has_new_message: true,
};

describe('MisReportes (HUC-08 S2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMarkReportRead.mockResolvedValue({ data: { has_new_message: false } });
  });

  it('lists each report with case number, date, warehouse, state and the new-message mark', async () => {
    mockGetMyReports.mockResolvedValue({ data: [pending, answered] });
    render(<MisReportes />);

    const first = await screen.findByTestId('report-2');
    expect(within(first).getByText('REP-000002')).toBeInTheDocument();
    expect(within(first).getByText('Bodega Norte')).toBeInTheDocument();
    expect(within(first).getByText('Pendiente')).toBeInTheDocument();
    expect(within(first).queryByText('Mensaje nuevo')).not.toBeInTheDocument();

    const second = screen.getByTestId('report-1');
    expect(within(second).getByText('En revisión')).toBeInTheDocument();
    expect(within(second).getByText('Mensaje nuevo')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Fecha' })).toBeInTheDocument();
  });

  it('opening an answered report shows the answer and clears the mark', async () => {
    mockGetMyReports.mockResolvedValue({ data: [answered] });
    render(<MisReportes />);

    const row = await screen.findByTestId('report-1');
    fireEvent.click(within(row).getByRole('button', { name: 'Ver detalle' }));

    expect(screen.getByText('Enviamos a un técnico mañana.')).toBeInTheDocument();
    expect(within(row).queryByText('Mensaje nuevo')).not.toBeInTheDocument();
    await waitFor(() => expect(mockMarkReportRead).toHaveBeenCalledWith(1));
  });

  it('a report without an answer says so and is not marked read', async () => {
    mockGetMyReports.mockResolvedValue({ data: [pending] });
    render(<MisReportes />);

    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle' }));

    expect(screen.getByText('El administrador aún no ha respondido.')).toBeInTheDocument();
    expect(mockMarkReportRead).not.toHaveBeenCalled();
  });

  it('brings the mark back if marking it read fails', async () => {
    mockGetMyReports.mockResolvedValue({ data: [answered] });
    mockMarkReportRead.mockRejectedValue(new Error('offline'));
    render(<MisReportes />);

    const row = await screen.findByTestId('report-1');
    fireEvent.click(within(row).getByRole('button', { name: 'Ver detalle' }));

    expect(await within(row).findByText('Mensaje nuevo')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    mockGetMyReports.mockResolvedValue({ data: [] });
    render(<MisReportes />);

    expect(await screen.findByText('Aún no has enviado reportes.')).toBeInTheDocument();
  });

  it('shows an error with a retry', async () => {
    mockGetMyReports.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ data: [pending] });
    render(<MisReportes />);

    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('REP-000002')).toBeInTheDocument();
  });
});
