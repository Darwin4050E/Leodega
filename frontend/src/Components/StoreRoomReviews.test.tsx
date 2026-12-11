import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import StoreRoomReviews from './StoreRoomReviews';

describe('StoreRoomReviews (HUC-09 S1)', () => {
  it('lists the public reviews with author, stars and comment', () => {
    render(
      <StoreRoomReviews
        total={12}
        reviews={[
          { id: 2, stars: 5, comment: 'Excelente bodega, muy limpia.', author: 'Ana T.', created_at: '2026-12-01T10:00:00Z' },
          { id: 1, stars: 3, comment: 'Correcta, nada especial.', author: 'Luis M.', created_at: null },
        ]}
      />
    );

    expect(screen.getByRole('heading', { name: /Reseñas · 12 reseñas/ })).toBeInTheDocument();
    expect(screen.getByText('Ana T.')).toBeInTheDocument();
    expect(screen.getByText('Excelente bodega, muy limpia.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '5 de 5 estrellas' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '3 de 5 estrellas' })).toBeInTheDocument();
  });

  it('says when there are no reviews yet', () => {
    render(<StoreRoomReviews total={0} reviews={[]} />);

    expect(screen.getByText('Esta bodega aún no tiene reseñas.')).toBeInTheDocument();
  });
});
