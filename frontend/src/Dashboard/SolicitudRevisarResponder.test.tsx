import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockGetReport = vi.hoisted(() => vi.fn());
const mockUpdateReportStatus = vi.hoisted(() => vi.fn());
vi.mock('../services/reports', () => ({
  getReport: mockGetReport,
  updateReportStatus: mockUpdateReportStatus,
}));

import SolicitudRevisarResponder from './SolicitudRevisarResponder';

const solicitud = { id: 7, nombre: 'Juan', tipo: 'Daño', fecha: '2026-01-01', estado: 'Pendiente', direccion: 'Calle 1' };

describe('SolicitudRevisarResponder resolution copy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetReport.mockResolvedValue({ data: {} });
  });

  const renderIt = () =>
    render(
      <SolicitudRevisarResponder
        solicitud={solicitud as never}
        onVolver={vi.fn()}
        onRechazar={vi.fn()}
      />,
    );

  it('offers "Marcar como completada" and keeps "Rechazar Reporte"', async () => {
    renderIt();
    expect(await screen.findByText('Marcar como completada')).toBeInTheDocument();
    expect(screen.queryByText('Marcar como Resuelto')).not.toBeInTheDocument();
    expect(screen.getByText('Rechazar Reporte')).toBeInTheDocument();
  });

  it('uses the same wording in the confirm screen', async () => {
    renderIt();
    fireEvent.click(await screen.findByText('Marcar como completada'));
    fireEvent.change(screen.getByLabelText('Comentario para el cliente'), {
      target: { value: 'Reparamos el techo.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar Resolución/ }));
    expect(screen.getAllByText('Marcar como completada')).toHaveLength(2);
    expect(screen.getByText('completada', { selector: 'b' })).toBeInTheDocument();
  });
});

describe('SolicitudRevisarResponder comment for the client (HUA-04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetReport.mockResolvedValue({ data: {} });
    mockUpdateReportStatus.mockResolvedValue({ data: {} });
  });

  const renderIt = (onVolver = vi.fn(), onRechazar = vi.fn()) => {
    render(<SolicitudRevisarResponder solicitud={solicitud as never} onVolver={onVolver} onRechazar={onRechazar} />);
    return { onVolver, onRechazar };
  };

  it('resolving asks for a comment and cannot be confirmed without it', async () => {
    renderIt();
    fireEvent.click(await screen.findByText('Marcar como completada'));

    const confirm = screen.getByRole('button', { name: /Confirmar Resolución/ });
    expect(screen.getByLabelText('Comentario para el cliente')).toBeInTheDocument();
    expect(confirm).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Comentario para el cliente'), { target: { value: '    ' } });
    expect(confirm).toBeDisabled();
  });

  it('sends the comment with the resolution', async () => {
    const { onVolver } = renderIt();
    fireEvent.click(await screen.findByText('Marcar como completada'));
    fireEvent.change(screen.getByLabelText('Comentario para el cliente'), {
      target: { value: '  Reparamos el techo el martes.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar Resolución/ }));

    // The confirm dialog repeats the comment before sending it.
    expect(screen.getByText('Reparamos el techo el martes.', { selector: 'p' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() =>
      expect(mockUpdateReportStatus).toHaveBeenCalledWith(7, {
        status: 'resolved',
        response: 'Reparamos el techo el martes.',
      })
    );
    expect(onVolver).toHaveBeenCalled();
  });

  it('rejecting still sends its reason, which now reaches the client', async () => {
    const { onRechazar } = renderIt();
    fireEvent.click(await screen.findByText('Rechazar Reporte'));
    expect(screen.getByText(/el cliente lo verá en “Mis reportes”/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/evidencia insuficiente/), { target: { value: 'Reporte duplicado' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar Rechazo/ }));

    await waitFor(() =>
      expect(mockUpdateReportStatus).toHaveBeenCalledWith(7, { status: 'canceled', cancelation_reason: 'Reporte duplicado' })
    );
    expect(onRechazar).toHaveBeenCalledWith('Reporte duplicado');
  });
});
