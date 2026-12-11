import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockSend = vi.hoisted(() => vi.fn());
const mockGetMine = vi.hoisted(() => vi.fn());

vi.mock('../services/inquiries', () => ({
  sendStoreRoomInquiry: mockSend,
  getMyStoreRoomInquiry: mockGetMine,
}));

import StoreRoomInquiry from './StoreRoomInquiry';

function renderInquiry(props: { isAuthenticated?: boolean; autoOpen?: boolean } = {}) {
  const onRequireLogin = vi.fn();
  const onOpenThread = vi.fn();
  render(
    <StoreRoomInquiry
      storeRoomId={7}
      isAuthenticated={props.isAuthenticated ?? true}
      autoOpen={props.autoOpen}
      onRequireLogin={onRequireLogin}
      onOpenThread={onOpenThread}
    />,
  );
  return { onRequireLogin, onOpenThread };
}

const ask = () => userEvent.click(screen.getByRole('button', { name: 'Preguntar al gestor' }));

describe('StoreRoomInquiry (HUC-04)', () => {
  beforeEach(() => {
    mockSend.mockReset();
    mockGetMine.mockReset();
    mockGetMine.mockResolvedValue({ data: { conversation_id: null } });
  });

  it('S1: sends the question and shows the ERS confirmation', async () => {
    mockSend.mockResolvedValue({ data: { message: 'ok', conversation_id: 12, message_id: 3 } });
    const { onOpenThread } = renderInquiry();

    await ask();
    await userEvent.type(screen.getByLabelText('Tu consulta para el gestor'), '  ¿Tiene rampa de carga?  ');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    expect(mockSend).toHaveBeenCalledWith(7, '¿Tiene rampa de carga?');
    expect(await screen.findByRole('status')).toHaveTextContent('Tu mensaje fue enviado. El gestor responderá pronto.');
    expect(screen.queryByLabelText('Tu consulta para el gestor')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Ver conversación' }));
    expect(onOpenThread).toHaveBeenCalledWith(12);
  });

  it('an empty question is not sent', async () => {
    renderInquiry();

    await ask();
    await userEvent.type(screen.getByLabelText('Tu consulta para el gestor'), '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Escribe tu consulta antes de enviarla.');
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('shows the server message when the warehouse is no longer available', async () => {
    mockSend.mockRejectedValue({
      response: { status: 404, data: { message: 'Esta bodega no existe o ya no está disponible' } },
    });
    renderInquiry();

    await ask();
    await userEvent.type(screen.getByLabelText('Tu consulta para el gestor'), 'Hola');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Esta bodega no existe o ya no está disponible');
    expect(screen.getByLabelText('Tu consulta para el gestor')).toHaveValue('Hola');
  });

  it('S3: a visitor is sent to log in and nothing is fetched or sent', async () => {
    const { onRequireLogin } = renderInquiry({ isAuthenticated: false });

    await ask();

    expect(onRequireLogin).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Tu consulta para el gestor')).not.toBeInTheDocument();
    expect(mockGetMine).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('S3: an expired session (401) also goes to log in', async () => {
    mockSend.mockRejectedValue({ response: { status: 401, data: { message: 'Unauthenticated.' } } });
    const { onRequireLogin } = renderInquiry();

    await ask();
    await userEvent.type(screen.getByLabelText('Tu consulta para el gestor'), 'Hola');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

    await waitFor(() => expect(onRequireLogin).toHaveBeenCalledTimes(1));
  });

  it('S3: coming back from login opens the form directly', () => {
    renderInquiry({ autoOpen: true });

    expect(screen.getByLabelText('Tu consulta para el gestor')).toBeInTheDocument();
  });

  it('S2: a client who already asked gets a link to the thread', async () => {
    mockGetMine.mockResolvedValue({ data: { conversation_id: 30 } });
    const { onOpenThread } = renderInquiry();

    expect(await screen.findByText('Ya le escribiste al gestor sobre esta bodega.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver conversación' }));

    expect(mockGetMine).toHaveBeenCalledWith(7);
    expect(onOpenThread).toHaveBeenCalledWith(30);
  });
});
